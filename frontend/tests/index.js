// `node --test frontend/tests` papkani modul sifatida yuklaydi (Node 24 papkani o'zi
// qidirmaydi) — shu fayl papkadagi barcha *.test.js fayllarni ulab beradi.
// `node --test "frontend/tests/*.test.js"` ham ishlaydi; bu fayl faqat qulaylik uchun.
const fs = require('fs');
const path = require('path');

for (const f of fs.readdirSync(__dirname).filter(n => n.endsWith('.test.js')).sort()) {
  require(path.join(__dirname, f));
}
