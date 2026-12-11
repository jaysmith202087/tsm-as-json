<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { TSMReader, tsmToJSON, type JSONDocument } from 'tsm-as-json';

const summary = ref('loading');

async function summarize(input: ArrayBuffer | Blob): Promise<string> {
  const doc: JSONDocument = await tsmToJSON(input, { time: 'iso' });
  const reader = await TSMReader.open(input);
  const net = await reader.readSeries('net,iface=eth0#!~#bytes_recv');
  const max = net.values[net.values.length - 1] as bigint;
  return `series=${doc.seriesCount} points=${doc.pointCount} first=${doc.series[0].points![0].time} max=${max.toString()}`;
}

onMounted(async () => {
  try {
    summary.value = await summarize(await (await fetch('/sample.tsm')).arrayBuffer());
  } catch (e) {
    summary.value = `error: ${String(e)}`;
  }
});

async function onFile(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (file) summary.value = await summarize(file);
}
</script>

<template>
  <main>
    <h1>tsm-as-json in Vue</h1>
    <input type="file" accept=".tsm" @change="onFile" />
    <pre id="result">{{ summary }}</pre>
  </main>
</template>
