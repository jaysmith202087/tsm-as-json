import { useEffect, useState, type ChangeEvent } from 'react';
import { TSMReader, tsmToJSON, type JSONDocument } from 'tsm-as-json';

// Shared check used by every compat app: proves decoding (incl. bigint) works in the browser.
async function summarize(input: ArrayBuffer | Blob): Promise<string> {
  const doc: JSONDocument = await tsmToJSON(input, { time: 'iso' });
  const reader = await TSMReader.open(input);
  const net = await reader.readSeries('net,iface=eth0#!~#bytes_recv');
  const max: bigint = net.values[net.values.length - 1] as bigint;
  return `series=${doc.seriesCount} points=${doc.pointCount} first=${doc.series[0].points![0].time} max=${max.toString()}`;
}

export default function App() {
  const [summary, setSummary] = useState('loading');

  useEffect(() => {
    fetch('/sample.tsm')
      .then((r) => r.arrayBuffer())
      .then(summarize)
      .then(setSummary)
      .catch((e: unknown) => setSummary(`error: ${String(e)}`));
  }, []);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setSummary(await summarize(file)); // File is read lazily via blobSource
  };

  return (
    <main>
      <h1>tsm-as-json in React</h1>
      <input type="file" accept=".tsm" onChange={onFile} />
      <pre id="result">{summary}</pre>
    </main>
  );
}
