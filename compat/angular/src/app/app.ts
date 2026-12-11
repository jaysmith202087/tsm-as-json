import { Component, OnInit, signal } from '@angular/core';
import { TSMReader, tsmToJSON, type JSONDocument } from 'tsm-as-json';

async function summarize(input: ArrayBuffer | Blob): Promise<string> {
  const doc: JSONDocument = await tsmToJSON(input, { time: 'iso' });
  const reader = await TSMReader.open(input);
  const net = await reader.readSeries('net,iface=eth0#!~#bytes_recv');
  const max = net.values[net.values.length - 1] as bigint;
  return `series=${doc.seriesCount} points=${doc.pointCount} first=${doc.series[0].points![0].time} max=${max.toString()}`;
}

@Component({
  selector: 'app-root',
  template: `
    <main>
      <h1>tsm-as-json in Angular</h1>
      <input type="file" accept=".tsm" (change)="onFile($event)" />
      <pre id="result">{{ summary() }}</pre>
    </main>
  `,
})
export class App implements OnInit {
  readonly summary = signal('loading');

  async ngOnInit(): Promise<void> {
    try {
      this.summary.set(await summarize(await (await fetch('/sample.tsm')).arrayBuffer()));
    } catch (e) {
      this.summary.set(`error: ${String(e)}`);
    }
  }

  async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.summary.set(await summarize(file));
  }
}
