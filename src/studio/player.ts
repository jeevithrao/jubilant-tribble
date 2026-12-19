import { Composition } from "./composition";
import { renderMelody, SAMPLE_RATE } from "./render";
export type PlaybackView={id:string|null;playing:boolean;position:number;duration:number};
export class CompositionPlayer {
  private buffer:AudioBuffer|null=null;
  private source:AudioBufferSourceNode|null=null;
  private id:string|null=null;
  private offset=0;
  private started=0;
  private output:GainNode;
  constructor(private ctx:AudioContext,dest:AudioNode){
    this.output=ctx.createGain();this.output.gain.value=.8;this.output.connect(dest);
  }
  load(c:Composition){
    if(c.id===this.id&&this.buffer)return;
    this.stop();const data=renderMelody(c);
    this.buffer=this.ctx.createBuffer(1,data.length,SAMPLE_RATE);
    this.buffer.getChannelData(0).set(data);this.id=c.id;
  }
  view():PlaybackView{
    const duration=(this.buffer?.duration??0)*1000;
    const position=Math.min(duration,(this.offset+(this.source?Math.max(0,this.ctx.currentTime-this.started):0))*1000);
    return {id:this.id,playing:!!this.source&&position<duration,position,duration};
  }
  private release(){
    const source=this.source;this.source=null;
    if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();}
  }
  play(){
    if(!this.buffer||this.ctx.state!=="running"||this.source)return;
    if(this.offset>=this.buffer.duration)this.offset=0;
    const source=this.ctx.createBufferSource();source.buffer=this.buffer;source.connect(this.output);
    source.onended=()=>{if(this.source!==source)return;this.source=null;this.offset=this.buffer?.duration??0;source.disconnect();};
    this.source=source;this.started=this.ctx.currentTime;
    source.start(0,this.offset);
  }
  pause(){this.offset=this.view().position/1000;this.release();}
  seek(ms:number){
    if(!this.buffer)return;
    const resume=this.view().playing;this.release();
    this.offset=Math.max(0,Math.min(this.buffer.duration,Number.isFinite(ms)?ms/1000:0));
    if(resume&&this.offset<this.buffer.duration)this.play();
  }
  stop(){this.release();this.offset=0;}
  dispose(){this.stop();this.buffer=null;this.id=null;this.output.disconnect();}
}
