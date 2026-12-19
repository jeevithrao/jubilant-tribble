import { Composition } from "./composition";
import { FLUTE_HARMONICS, melodyFrequency } from "../audio/synthesis";
export const SAMPLE_RATE=24000;
const TABLE_SIZE=2048;
function wavetable(flute:boolean){
  const table=new Float32Array(TABLE_SIZE);
  const harmonics=flute?FLUTE_HARMONICS:[0,1];
  for(let i=0;i<TABLE_SIZE;i++){
    for(let h=1;h<harmonics.length;h++)table[i]+=harmonics[h]*Math.sin(2*Math.PI*h*i/TABLE_SIZE);
  }
  return table;
}
const fluteWave=wavetable(true), sineWave=wavetable(false);
/** Re-synthesize the melody control track. Smooth pitch changes and envelope
 * attacks/releases; export and in-app playback use the identical PCM. */
export function renderMelody(c:Composition, sampleRate=SAMPLE_RATE):Float32Array{
  const samples=new Float32Array(Math.ceil(c.duration*sampleRate/1000));
  const table=c.voice==="flute"?fluteWave:sineWave;
  let index=-1, next=0, phase=0, hz=melodyFrequency(c.saHz,0,c.register), targetHz=hz, amp=0,targetAmp=0,gate=false;
  const pitchAlpha=1-Math.exp(-1/(sampleRate*.009)), attackAlpha=1-Math.exp(-1/(sampleRate*.025)), releaseAlpha=1-Math.exp(-1/(sampleRate*.035));
  for(let s=0;s<samples.length;s++){
    while(index+1<c.points.length && s>=next){
      const [,pitch,volume]=c.points[++index];
      next=index+1<c.points.length?Math.round(c.points[index+1][0]*sampleRate/1000):Infinity;
      if(pitch!==null){targetHz=melodyFrequency(c.saHz,pitch,c.register);if(!gate)hz=targetHz;targetAmp=Math.pow(volume,1.2)*.23;}
      else targetAmp=0;
      gate=pitch!==null;
    }
    hz+=(targetHz-hz)*pitchAlpha;
    amp+=(targetAmp-amp)*(targetAmp>amp?attackAlpha:releaseAlpha);
    phase=(phase+hz*TABLE_SIZE/sampleRate)%TABLE_SIZE;
    const i=Math.floor(phase),frac=phase-i;
    const fade=Math.min(1,(samples.length-1-s)/(sampleRate*.015));
    samples[s]=(table[i]+(table[(i+1)%TABLE_SIZE]-table[i])*frac)*amp*fade;
  }
  return samples;
}
export function encodeWav(samples:Float32Array,sampleRate=SAMPLE_RATE):ArrayBuffer{
  const buffer=new ArrayBuffer(44+samples.length*2),view=new DataView(buffer);
  function tag(offset:number,s:string){for(let i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i));}
  tag(0,"RIFF");view.setUint32(4,buffer.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  tag(36,"data");view.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++){const v=Math.max(-1,Math.min(1,samples[i]));view.setInt16(44+i*2,Math.round(v*(v<0?32768:32767)),true);}
  return buffer;
}
