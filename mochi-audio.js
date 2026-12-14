(() => {
  "use strict";

  function createFoleyBuffer(audio, name) {
    const clip = window.kagamiFoley?.[name];
    if (!clip) return null;
    const pcm = atob(clip);
    const buffer = audio.createBuffer(1, pcm.length / 2, 16000);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) {
      const value = pcm.charCodeAt(index * 2) | pcm.charCodeAt(index * 2 + 1) << 8;
      samples[index] = (value < 32768 ? value : value - 65536) / 32768;
    }
    return buffer;
  }

  window.createMochiAudio = (audio, output) => {
    const buffers = new Map();
    return (id) => {
      if (!buffers.has(id)) buffers.set(id, createFoleyBuffer(audio, id));
      const buffer = buffers.get(id);
      if (!buffer) return;
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(output);
      source.start();
    };
  };
})();
