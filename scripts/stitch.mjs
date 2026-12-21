// Optional development tooling. Never imported by the application or client bundle.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const key = process.env.STITCH_API_KEY;
if (!key)
  throw new Error(
    'Set STITCH_API_KEY in the local environment. Never commit it.',
  );
const [method = 'tools/list', tool, inputFile, outputFile] =
  process.argv.slice(2);
const params =
  method === 'tools/call'
    ? {
        name: tool,
        arguments: inputFile
          ? JSON.parse(await readFile(inputFile, 'utf8'))
          : {},
      }
    : {};
const response = await fetch('https://stitch.googleapis.com/mcp', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'X-Goog-Api-Key': key,
  },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  signal: AbortSignal.timeout(240000),
});
if (!response.ok)
  throw new Error(`Stitch request failed with HTTP ${response.status}.`);
const result = await response.json();
if (result.error || result.result?.isError)
  throw new Error(
    'Stitch returned an error. No successful result was recorded.',
  );
if (outputFile) {
  await mkdir('.cache', { recursive: true });
  await writeFile(outputFile, JSON.stringify(result, null, 2));
}
if (method === 'tools/list') {
  for (const entry of result.result?.tools || [])
    if (
      [
        'generate_screen_from_text',
        'edit_screens',
        'get_screen',
        'download_file',
      ].includes(entry.name)
    )
      console.log(
        JSON.stringify({
          name: entry.name,
          description: entry.description,
          inputSchema: entry.inputSchema,
        }),
      );
} else console.log(JSON.stringify(result).slice(0, 7000));
