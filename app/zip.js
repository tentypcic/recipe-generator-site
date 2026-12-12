// ZIP32, metoda STORE. Dane i nazwy plików są kodowane w UTF-8.
function projectZip(files) {
  const encoder = new TextEncoder();
  const table = Uint32Array.from({length: 256}, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n;
  });
  const local = [], central = [];
  let offset = 0, directorySize = 0;
  const now = new Date();
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  function header(length, signature) {
    const view = new DataView(new ArrayBuffer(length));
    view.setUint32(0, signature, true);
    return view;
  }
  for (const file of files) {
    const name = encoder.encode(file.name), data = encoder.encode(file.text);
    let crc = 0xffffffff;
    for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    const entry = header(30, 0x04034b50);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 0x800, true);
    entry.setUint16(10, time, true);
    entry.setUint16(12, date, true);
    entry.setUint32(14, ~crc, true);
    entry.setUint32(18, data.length, true);
    entry.setUint32(22, data.length, true);
    entry.setUint16(26, name.length, true);
    local.push(entry, name, data);
    const record = header(46, 0x02014b50);
    record.setUint16(4, 20, true);
    new Uint8Array(record.buffer).set(new Uint8Array(entry.buffer, 4), 6);
    record.setUint32(42, offset, true);
    central.push(record, name);
    offset += 30 + name.length + data.length;
    directorySize += 46 + name.length;
    if (offset + directorySize >= 0xffffffff) throw Error('Projekt jest za duży dla ZIP32.');
  }
  const end = header(22, 0x06054b50);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...local, ...central, end], {type: 'application/zip'});
}
