import { readFile, writeFile, mkdir } from 'node:fs/promises';

const [inputFile, outputDirectory] = process.argv.slice(2);
if (!inputFile || !outputDirectory || !process.env.STITCH_API_KEY)
  throw new Error(
    'Provide input JSON, output directory, and STITCH_API_KEY in the local environment.',
  );
const response = JSON.parse(await readFile(inputFile, 'utf8'));
const data =
  response.result.structuredContent ||
  JSON.parse(
    response.result.content.find((entry) => entry.type === 'text').text,
  );
await mkdir(outputDirectory, { recursive: true });
const manifest = [];
for (const entry of data.outputComponents || []) {
  if (entry.text) console.log(entry.text);
  for (const screen of entry.design?.screens || []) {
    const title = screen.title.toLowerCase();
    const label =
      title.includes('empty workspace') || title.includes('onboarding')
        ? 'empty-onboarding'
        : title.includes('integrated navigation') ||
            title.includes('product shell')
          ? 'navigation-shell'
          : title.includes('mobile executive')
            ? 'dashboard-mobile'
            : title.includes('executive dashboard')
              ? 'dashboard-desktop'
              : title.includes('finops advisor') || title.includes('advisor')
                ? 'finops-advisor'
                : title.includes('recommendation investigation') ||
                    title.includes('recommendation detail')
                  ? 'recommendation-detail'
                  : title.includes('optimization dashboard') ||
                      title.includes('resource optimization')
                    ? 'optimization-dashboard'
                    : title.includes('resource inventory')
                      ? 'resource-inventory'
                      : title.includes('anomaly review') ||
                          title.includes('resolution')
                        ? 'anomaly-review'
                        : title.includes('anomaly investigation') ||
                            (title.includes('anomaly') &&
                              title.includes('evidence'))
                          ? 'anomaly-investigation'
                          : title.includes('anomaly detection') ||
                              title.includes('anomalies')
                            ? 'anomalies-workspace'
                            : title.includes('alert')
                              ? 'budget-alerts'
                              : title.includes('budget detail') ||
                                  title.includes('detail & history') ||
                                  title.includes('detail and history')
                                ? 'budget-detail'
                                : title.includes('create / edit') ||
                                    title.includes('create/edit budget') ||
                                    title.includes('create budget') ||
                                    title.includes('budget form')
                                  ? 'budget-form'
                                  : title.includes('budget management') ||
                                      title.includes('budgets')
                                    ? 'budgets-workspace'
                                    : title.includes('investigation')
                                      ? 'cost-investigation'
                                      : title.includes('forecast')
                                        ? 'forecast'
                                        : title.includes('cost explorer') ||
                                            title.includes(
                                              'analytics workspace',
                                            )
                                          ? 'cost-explorer'
                                          : title.includes('add cloud')
                                            ? 'add-account'
                                            : title.includes('billing import')
                                              ? 'billing-import'
                                              : title.includes('history')
                                                ? 'sync-history'
                                                : title.includes(
                                                      'cloud accounts',
                                                    )
                                                  ? 'cloud-accounts'
                                                  : null;
    if (!label)
      throw new Error(
        'Unexpected additional screen; inspect before exporting.',
      );
    for (const [field, extension] of [
      ['htmlCode', 'html'],
      ['screenshot', 'png'],
    ]) {
      const result = await fetch('https://stitch.googleapis.com/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'X-Goog-Api-Key': process.env.STITCH_API_KEY,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'download_file',
            arguments: { name: screen[field].name },
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!result.ok)
        throw new Error(`Stitch export failed with HTTP ${result.status}.`);
      const payload = await result.json();
      if (payload.error || payload.result?.isError)
        throw new Error('Stitch export failed.');
      const file =
        payload.result.structuredContent ||
        JSON.parse(
          payload.result.content.find((part) => part.type === 'text').text,
        );
      await writeFile(
        `${outputDirectory}/${label}.${extension}`,
        field === 'htmlCode' ? file.html : Buffer.from(file.image, 'base64'),
      );
    }
    manifest.push({
      label,
      name: screen.name,
      title: screen.title,
      id: screen.id,
      html: screen.htmlCode.name,
      screenshot: screen.screenshot.name,
      width: screen.width,
      height: screen.height,
    });
    console.log(`Exported ${label}: ${screen.id}`);
  }
}
await writeFile(
  `${outputDirectory}/manifest.json`,
  JSON.stringify({ projectId: data.projectId, screens: manifest }, null, 2),
);
