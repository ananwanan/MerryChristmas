import { readdirSync, readFileSync } from 'node:fs';
for (const path of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (path.isDirectory()) continue;
  const file = path.parentPath + '/' + path.name;
  if (
    /christmas\.local|assets-private|dist-private|output[\\/]private|M11_CANARY|VITE_PRIVATE|models[\\/]custom\.glb/i.test(
      file + '\n' + readFileSync(file, 'latin1'),
    )
  )
    throw Error('Public distribution contains a restricted marker');
}
console.log('Public artifact scan passed');
