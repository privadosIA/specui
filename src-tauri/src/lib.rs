use std::net::TcpListener;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, Manager, RunEvent, Url};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

/// Puerto que se prefiere SIEMPRE: así el origen (`http://localhost:38211`) no cambia entre arranques y el almacenamiento del
/// navegador (recientes, último proyecto, tamaño de modales y del panel) se conserva. Si está ocupado se usa uno libre.
const PREFERRED_PORT: u16 = 38211;

/// Cuánto se espera a que el backend anuncie su puerto antes de mostrar un error.
const START_TIMEOUT: Duration = Duration::from_secs(30);

/// Carpetas habituales de Homebrew, que una app lanzada desde el Finder no tiene en el PATH. Se AÑADEN al final: las herramientas del
/// sistema (`/usr/bin/ssh`, `/usr/bin/git`) siguen ganando.
const EXTRA_PATH: &str = "/opt/homebrew/bin:/usr/local/bin";

/// El proceso hijo del backend, para poder matarlo al cerrar: si no, quedaría un Node huérfano tras salir de la app.
struct SidecarState(Mutex<Option<CommandChild>>);

/// En Windows, `resource_dir()` devuelve rutas con prefijo `\\?\` que Node no sabe manejar. Inocuo en macOS.
fn normalize_path(path: &Path) -> String {
    let s = path.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").map(str::to_string).unwrap_or(s)
}

/// El puerto del backend: el preferido si está libre; si no, uno libre que elige el sistema; y si ni eso, 0 (el backend lo pedirá él).
fn pick_port() -> u16 {
    if TcpListener::bind(("127.0.0.1", PREFERRED_PORT)).is_ok() {
        return PREFERRED_PORT;
    }
    TcpListener::bind(("127.0.0.1", 0))
        .ok()
        .and_then(|listener| listener.local_addr().ok())
        .map(|addr| addr.port())
        .unwrap_or(0)
}

/// El PATH heredado más las carpetas de Homebrew al final (solo en macOS y Linux: en Windows el PATH se deja tal cual).
fn path_with_extras() -> String {
    let current = std::env::var("PATH").unwrap_or_default();
    if cfg!(windows) {
        return current;
    }
    if current.is_empty() {
        EXTRA_PATH.to_string()
    } else {
        format!("{current}:{EXTRA_PATH}")
    }
}

/// Muestra el error en la página de arranque (en vez de dejar la ventana en blanco).
fn show_failure(app: &AppHandle, reason: &str, detail: &str) {
    eprintln!("[tauri] fallo al arrancar el backend: {reason} {detail}");
    if let Some(window) = app.get_webview_window("main") {
        let reason = serde_json::to_string(reason).unwrap_or_else(|_| "\"\"".into());
        let detail = serde_json::to_string(detail).unwrap_or_else(|_| "\"\"".into());
        let _ = window.eval(format!("window.__specuiFail({reason}, {detail})"));
    }
}

/// Mata el backend si sigue vivo (al cerrar la ventana y al salir de la app).
fn kill_sidecar(app: &AppHandle) {
    if let Some(state) = app.try_state::<SidecarState>() {
        if let Some(child) = state.0.lock().unwrap().take() {
            let _ = child.kill();
        }
    }
}

/// Lanza el backend (Node real embebido) y, cuando anuncia su puerto, navega la ventana a él.
fn start_backend(app: &AppHandle) -> Result<(), String> {
    let resources = app
        .path()
        .resource_dir()
        .map_err(|e| format!("no se pudo resolver la carpeta de recursos: {e}"))?;
    let main_js = resources.join("backend").join("dist").join("main.js");
    let frontend = resources.join("frontend").join("dist").join("specui-frontend").join("browser");
    if !main_js.exists() {
        return Err(format!("falta el backend empaquetado: {}", normalize_path(&main_js)));
    }
    let port = pick_port();

    eprintln!("[tauri] recursos = {}", resources.display());
    eprintln!("[tauri] puerto = {port}");

    let (mut rx, child) = app
        .shell()
        .sidecar("node")
        .map_err(|e| format!("el sidecar de Node no está registrado: {e}"))?
        .args([normalize_path(&main_js)])
        .env("PORT", port.to_string())
        // Siempre en loopback: gana a lo que haya guardado en ~/.specui/settings.json (un 0.0.0.0 no expone la API).
        .env("HOST", "127.0.0.1")
        // Con esto el backend se apaga solo si la app muere de golpe (se le cierra la entrada estándar).
        .env("SPECUI_DESKTOP", "1")
        .env("FRONTEND_DIST", normalize_path(&frontend))
        .env("PATH", path_with_extras())
        .spawn()
        .map_err(|e| format!("no se pudo arrancar el backend: {e}"))?;

    app.state::<SidecarState>().0.lock().unwrap().replace(child);

    let ready = Arc::new(AtomicBool::new(false));

    // Si no hay respuesta a tiempo, se dice en la ventana.
    {
        let (app, ready) = (app.clone(), ready.clone());
        std::thread::spawn(move || {
            std::thread::sleep(START_TIMEOUT);
            // `swap` deja el estado en «resuelto»: así la muerte del backend que sigue no enseña un segundo error encima de este.
            if !ready.swap(true, Ordering::SeqCst) {
                show_failure(&app, &format!("El servidor no respondió en {} segundos.", START_TIMEOUT.as_secs()), "");
                kill_sidecar(&app);
            }
        });
    }

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        // Últimas líneas de salida, para enseñarlas si el backend termina sin anunciar su puerto.
        let mut tail: Vec<String> = Vec::new();
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line) | CommandEvent::Stderr(line) => {
                    let line = String::from_utf8_lossy(&line).trim_end().to_string();
                    eprintln!("[backend] {line}");
                    if let Some(port) = line.strip_prefix("SPECUI_PORT=").and_then(|p| p.trim().parse::<u16>().ok()) {
                        ready.store(true, Ordering::SeqCst);
                        if let (Some(window), Ok(url)) = (app.get_webview_window("main"), Url::parse(&format!("http://localhost:{port}"))) {
                            let _ = window.navigate(url);
                        }
                    } else if !line.is_empty() {
                        tail.push(line);
                        if tail.len() > 20 {
                            tail.remove(0);
                        }
                    }
                }
                CommandEvent::Error(error) => tail.push(error),
                CommandEvent::Terminated(payload) => {
                    if !ready.swap(true, Ordering::SeqCst) {
                        show_failure(&app, &format!("El servidor terminó antes de arrancar (código {:?}).", payload.code), &tail.join("\n"));
                    }
                    break;
                }
                _ => {}
            }
        }
    });

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(SidecarState(Mutex::new(None)))
        .setup(|app| {
            if let Err(reason) = start_backend(app.handle()) {
                show_failure(app.handle(), &reason, "");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                kill_sidecar(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("error al construir la aplicación de Tauri");

    app.run(|handle, event| {
        // Cmd+Q y la salida normal no pasan por `CloseRequested`: también se mata aquí.
        if let RunEvent::ExitRequested { .. } | RunEvent::Exit = event {
            kill_sidecar(handle);
        }
    });
}
