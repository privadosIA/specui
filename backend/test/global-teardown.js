const { rmSync } = require('fs');
const { tmpdir } = require('os');
const { join } = require('path');

module.exports = async () => {
  rmSync(join(tmpdir(), 'specui-fake-ssh'), { recursive: true, force: true });
};
