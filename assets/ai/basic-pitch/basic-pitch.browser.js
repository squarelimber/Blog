/* Browser wrapper derived from @spotify/basic-pitch (Apache-2.0 License, see ./LICENSE).
   Requires global `window.tf` (loaded from ./tf.es2017.min.js).
   Exposes `window.BasicPitchLib = { BasicPitch, outputToNotesPoly, noteFramesToTime, AUDIO_SAMPLE_RATE }`. */
(() => {
  'use strict';

  const OUTPUT_TO_TENSOR_NAME = {
    contours: 'Identity',
    onsets: 'Identity_2',
    frames: 'Identity_1'
  };
  const NUM_CHANNELS = 1;
  const AUDIO_SAMPLE_RATE = 22050;
  const FFT_HOP = 256;
  const ANNOTATIONS_FPS = Math.floor(AUDIO_SAMPLE_RATE / FFT_HOP);
  const AUDIO_WINDOW_LENGTH_SECONDS = 2;
  const ANNOT_N_FRAMES = ANNOTATIONS_FPS * AUDIO_WINDOW_LENGTH_SECONDS;
  const AUDIO_N_SAMPLES = AUDIO_SAMPLE_RATE * AUDIO_WINDOW_LENGTH_SECONDS - FFT_HOP;
  const N_OVERLAPPING_FRAMES = 30;
  const N_OVERLAP_OVER_2 = Math.floor(N_OVERLAPPING_FRAMES / 2);
  const OVERLAP_LENGTH_FRAMES = N_OVERLAPPING_FRAMES * FFT_HOP;
  const HOP_SIZE = AUDIO_N_SAMPLES - OVERLAP_LENGTH_FRAMES;
  const MIDI_OFFSET = 21;
  const MAX_FREQ_IDX = 87;
  const WINDOW_OFFSET = (FFT_HOP / AUDIO_SAMPLE_RATE) * (ANNOT_N_FRAMES - AUDIO_N_SAMPLES / FFT_HOP) + 0.0018;

  const hzToMidi = hz => 12 * (Math.log2(hz) - Math.log2(440.0)) + 69;
  const modelFrameToTime = frame =>
    (frame * FFT_HOP) / AUDIO_SAMPLE_RATE - WINDOW_OFFSET * Math.floor(frame / ANNOT_N_FRAMES);

  class BasicPitch {
    constructor(modelOrModelPath) {
      if (!window.tf) throw new Error('TensorFlow.js (window.tf) is not loaded');
      this.model = typeof modelOrModelPath === 'string'
        ? window.tf.loadGraphModel(modelOrModelPath)
        : modelOrModelPath;
    }

    async evaluateModel(resampledBuffer, onComplete, percentCallback) {
      const tf = window.tf;
      let singleChannelAudioData;
      if (resampledBuffer instanceof Float32Array) {
        singleChannelAudioData = resampledBuffer;
      } else {
        if (resampledBuffer.sampleRate !== AUDIO_SAMPLE_RATE) {
          throw new Error('Input audio must be resampled to ' + AUDIO_SAMPLE_RATE + ' Hz');
        }
        if (resampledBuffer.numberOfChannels !== NUM_CHANNELS) {
          throw new Error('Input audio must be mono');
        }
        singleChannelAudioData = resampledBuffer.getChannelData(0);
      }

      const model = await this.model;
      const audioOriginalLength = singleChannelAudioData.length;
      const reshapedInput = tf.tidy(() => {
        const wavSamples = tf.concat1d([
          tf.zeros([Math.floor(OVERLAP_LENGTH_FRAMES / 2)], 'float32'),
          tf.tensor1d(singleChannelAudioData, 'float32')
        ]);
        return tf.expandDims(tf.signal.frame(wavSamples, AUDIO_N_SAMPLES, HOP_SIZE, true, 0), -1);
      });

      const nOutputFramesOriginal = Math.floor(audioOriginalLength * (ANNOTATIONS_FPS / AUDIO_SAMPLE_RATE));
      const totalBatches = reshapedInput.shape[0];
      let calculatedFrames = 0;

      try {
        for (let i = 0; i < totalBatches; ++i) {
          if (percentCallback) percentCallback(i / totalBatches);
          if (calculatedFrames >= nOutputFramesOriginal) break;

          const tensors = tf.tidy(() => {
            const singleBatch = tf.slice(reshapedInput, i, 1);
            const results = model.execute(singleBatch, [
              OUTPUT_TO_TENSOR_NAME.frames,
              OUTPUT_TO_TENSOR_NAME.onsets,
              OUTPUT_TO_TENSOR_NAME.contours
            ]);
            const unwrap = res => {
              const sliced = res.slice([0, N_OVERLAP_OVER_2, 0], [-1, res.shape[1] - 2 * N_OVERLAP_OVER_2, -1]);
              const sh = sliced.shape;
              return sliced.reshape([sh[0] * sh[1], sh[2]]);
            };
            let fT = unwrap(results[0]);
            let oT = unwrap(results[1]);
            let cT = unwrap(results[2]);
            const chunkFrames = fT.shape[0];
            if (chunkFrames + calculatedFrames > nOutputFramesOriginal) {
              const take = nOutputFramesOriginal - calculatedFrames;
              fT = fT.slice([0, 0], [take, -1]);
              oT = oT.slice([0, 0], [take, -1]);
              cT = cT.slice([0, 0], [take, -1]);
            }
            return { fT, oT, cT, count: fT.shape[0] };
          });

          const fArr = await tensors.fT.array();
          const oArr = await tensors.oT.array();
          const cArr = await tensors.cT.array();
          tensors.fT.dispose();
          tensors.oT.dispose();
          tensors.cT.dispose();

          calculatedFrames += tensors.count;
          onComplete(fArr, oArr, cArr);
          // Yield briefly so UI progress bar stays responsive
          await new Promise(r => setTimeout(r, 0));
        }
      } finally {
        reshapedInput.dispose();
      }
      if (percentCallback) percentCallback(1.0);
    }
  }

  function argMax(arr) {
    if (!arr.length) return null;
    let best = 0;
    for (let i = 1; i < arr.length; i++) if (arr[i] > arr[best]) best = i;
    return best;
  }

  function whereGreaterThanAxis1(arr2d, threshold) {
    const outputX = [];
    const outputY = [];
    for (let i = 0; i < arr2d.length; i++) {
      const row = arr2d[i];
      for (let j = 0; j < row.length; j++) {
        if (row[j] > threshold) {
          outputX.push(i);
          outputY.push(j);
        }
      }
    }
    return [outputX, outputY];
  }

  function globalMax(array) {
    let m = 0;
    for (let i = 0; i < array.length; i++) {
      const row = array[i];
      for (let j = 0; j < row.length; j++) if (row[j] > m) m = row[j];
    }
    return m;
  }

  function min3dForAxis0(array) {
    const minArray = array[0].map(v => v.slice());
    for (let x = 1; x < array.length; ++x) {
      for (let y = 0; y < array[0].length; ++y) {
        for (let z = 0; z < array[0][0].length; ++z) {
          if (array[x][y][z] < minArray[y][z]) minArray[y][z] = array[x][y][z];
        }
      }
    }
    return minArray;
  }

  function max3dForAxis0(array) {
    const maxArray = array[0].map(v => v.slice());
    for (let x = 1; x < array.length; ++x) {
      for (let y = 0; y < array[0].length; ++y) {
        for (let z = 0; z < array[0][0].length; ++z) {
          if (array[x][y][z] > maxArray[y][z]) maxArray[y][z] = array[x][y][z];
        }
      }
    }
    return maxArray;
  }

  function argRelMax(array, order = 1) {
    const result = [];
    const rows = array.length;
    const cols = rows ? array[0].length : 0;
    for (let col = 0; col < cols; ++col) {
      for (let row = 0; row < rows; ++row) {
        let isRelMax = true;
        const lo = Math.max(0, row - order);
        const hi = Math.min(rows - 1, row + order);
        for (let r = lo; isRelMax && r <= hi; ++r) {
          if (r !== row) isRelMax = isRelMax && array[row][col] > array[r][col];
        }
        if (isRelMax) result.push([row, col]);
      }
    }
    return result;
  }

  function constrainFrequency(onsets, frames, maxFreq, minFreq) {
    if (maxFreq) {
      const maxFreqIdx = Math.max(0, Math.min(88, Math.floor(hzToMidi(maxFreq) - MIDI_OFFSET)));
      for (let i = 0; i < onsets.length; i++) onsets[i].fill(0, maxFreqIdx);
      for (let i = 0; i < frames.length; i++) frames[i].fill(0, maxFreqIdx);
    }
    if (minFreq) {
      const minFreqIdx = Math.max(0, Math.min(88, Math.floor(hzToMidi(minFreq) - MIDI_OFFSET)));
      for (let i = 0; i < onsets.length; i++) onsets[i].fill(0, 0, minFreqIdx);
      for (let i = 0; i < frames.length; i++) frames[i].fill(0, 0, minFreqIdx);
    }
  }

  function getInferredOnsets(onsets, frames, nDiff = 2) {
    const diffs = [];
    for (let n = 1; n <= nDiff; n++) {
      const zeros = Array.from({ length: n }, () => new Array(frames[0].length).fill(0));
      const padded = zeros.concat(frames);
      const nPlus = padded.slice(n);
      const minusN = padded.slice(0, -n);
      diffs.push(nPlus.map((row, r) => row.map((v, c) => v - minusN[r][c])));
    }
    let frameDiff = min3dForAxis0(diffs);
    frameDiff = frameDiff.map((row, r) => (r < nDiff ? new Array(row.length).fill(0) : row.map(v => Math.max(v, 0))));
    const onsetMax = globalMax(onsets);
    const frameDiffMax = globalMax(frameDiff);
    if (frameDiffMax > 0) {
      frameDiff = frameDiff.map(row => row.map(v => (onsetMax * v) / frameDiffMax));
    }
    return max3dForAxis0([onsets, frameDiff]);
  }

  function outputToNotesPoly(
    frames,
    onsets,
    onsetThresh = 0.5,
    frameThresh = 0.3,
    minNoteLen = 5,
    inferOnsets = true,
    maxFreq = null,
    minFreq = null,
    melodiaTrick = true,
    energyTolerance = 11
  ) {
    if (!frames || !frames.length) return [];
    const nFrames = frames.length;
    const fCopy = frames.map(row => row.slice());
    const oCopy = onsets.map(row => row.slice());
    constrainFrequency(oCopy, fCopy, maxFreq, minFreq);
    const inferredOnsets = inferOnsets ? getInferredOnsets(oCopy, fCopy) : oCopy;

    const peakThresholdMatrix = inferredOnsets.map(o => new Array(o.length).fill(0));
    argRelMax(inferredOnsets).forEach(([row, col]) => {
      peakThresholdMatrix[row][col] = inferredOnsets[row][col];
    });
    const [noteStarts, freqIdxs] = whereGreaterThanAxis1(peakThresholdMatrix, onsetThresh);
    noteStarts.reverse();
    freqIdxs.reverse();

    const remainingEnergy = fCopy.map(frame => frame.slice());
    const noteEvents = [];
    for (let idx = 0; idx < noteStarts.length; idx++) {
      const noteStartIdx = noteStarts[idx];
      const freqIdx = freqIdxs[idx];
      if (noteStartIdx >= nFrames - 1) continue;
      let i = noteStartIdx + 1;
      let k = 0;
      while (i < nFrames - 1 && k < energyTolerance) {
        if (remainingEnergy[i][freqIdx] < frameThresh) k += 1;
        else k = 0;
        i += 1;
      }
      i -= k;
      if (i - noteStartIdx <= minNoteLen) continue;
      for (let j = noteStartIdx; j < i; ++j) {
        remainingEnergy[j][freqIdx] = 0;
        if (freqIdx < MAX_FREQ_IDX) remainingEnergy[j][freqIdx + 1] = 0;
        if (freqIdx > 0) remainingEnergy[j][freqIdx - 1] = 0;
      }
      let ampSum = 0;
      for (let j = noteStartIdx; j < i; j++) ampSum += fCopy[j][freqIdx];
      noteEvents.push({
        startFrame: noteStartIdx,
        durationFrames: i - noteStartIdx,
        pitchMidi: freqIdx + MIDI_OFFSET,
        amplitude: ampSum / (i - noteStartIdx)
      });
    }

    if (melodiaTrick) {
      let safety = 0;
      while (globalMax(remainingEnergy) > frameThresh && safety++ < 2000) {
        let iMid = 0, freqIdx = 0, bestVal = -1;
        for (let r = 0; r < nFrames; r++) {
          const c = argMax(remainingEnergy[r]);
          if (remainingEnergy[r][c] > bestVal) {
            bestVal = remainingEnergy[r][c];
            iMid = r;
            freqIdx = c;
          }
        }
        remainingEnergy[iMid][freqIdx] = 0;
        let i = iMid + 1;
        let k = 0;
        while (i < nFrames - 1 && k < energyTolerance) {
          if (remainingEnergy[i][freqIdx] < frameThresh) k += 1;
          else k = 0;
          remainingEnergy[i][freqIdx] = 0;
          if (freqIdx < MAX_FREQ_IDX) remainingEnergy[i][freqIdx + 1] = 0;
          if (freqIdx > 0) remainingEnergy[i][freqIdx - 1] = 0;
          i += 1;
        }
        const iEnd = i - 1 - k;
        i = iMid - 1;
        k = 0;
        while (i > 0 && k < energyTolerance) {
          if (remainingEnergy[i][freqIdx] < frameThresh) k += 1;
          else k = 0;
          remainingEnergy[i][freqIdx] = 0;
          if (freqIdx < MAX_FREQ_IDX) remainingEnergy[i][freqIdx + 1] = 0;
          if (freqIdx > 0) remainingEnergy[i][freqIdx - 1] = 0;
          i -= 1;
        }
        const iStart = i + 1 + k;
        if (iEnd - iStart <= minNoteLen || iStart < 0 || iEnd >= nFrames) continue;
        let ampSum = 0;
        for (let j = iStart; j < iEnd; j++) ampSum += fCopy[j][freqIdx];
        noteEvents.push({
          startFrame: iStart,
          durationFrames: iEnd - iStart,
          pitchMidi: freqIdx + MIDI_OFFSET,
          amplitude: ampSum / (iEnd - iStart)
        });
      }
    }
    return noteEvents;
  }

  function noteFramesToTime(notes) {
    return notes.map(note => ({
      pitchMidi: note.pitchMidi,
      amplitude: note.amplitude,
      startTimeSeconds: modelFrameToTime(note.startFrame),
      durationSeconds: modelFrameToTime(note.startFrame + note.durationFrames) - modelFrameToTime(note.startFrame)
    }));
  }

  window.BasicPitchLib = {
    AUDIO_SAMPLE_RATE,
    BasicPitch,
    outputToNotesPoly,
    noteFramesToTime
  };
})();
