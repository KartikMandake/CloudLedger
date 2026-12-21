import { readFile, writeFile, copyFile, constants } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

for (const workspace of ['server', 'client']) {
  const target = fileURLToPath(
    new URL(`../${workspace}/.env`, import.meta.url),
  );
  const template = fileURLToPath(
    new URL(`../${workspace}/.env.example`, import.meta.url),
  );
  try {
    await copyFile(template, target, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (workspace !== 'server') continue;
  let contents = await readFile(target, 'utf8');
  for (const name of ['JWT_SECRET', 'CSRF_SECRET']) {
    const line = new RegExp(`^${name}=(.*)$`, 'm');
    const existing = contents.match(line);
    if (existing && existing[1].trim()) continue;
    const value = `${name}=${randomBytes(32).toString('hex')}`;
    contents = existing
      ? contents.replace(line, value)
      : `${contents.trimEnd()}\n${value}\n`;
  }
  await writeFile(target, contents);
}
console.log(
  'Local environment files are ready. Existing nonempty secrets were preserved. Configure a replica-set MONGODB_URI in server/.env. Secret values were not printed.',
);
