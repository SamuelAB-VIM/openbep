// The Compliance page in VIM Flex: opens the plan, runs the check on the open model, and gives the results to view.js,
// the same panel, timeline and floor plan as the web page. This file is what only VIM Flex can do: its layout, its files, its 3D view.
import * as Widgets from "vimflex://shell/components/widgets.js";
import * as DS from "vimflex://shell/components/ds/ds.js";
import * as VQ from "./lib/vf-query.js";
import { check, readRequirementFile } from "./check.js";
import { plain } from "./tables.js";
import * as History from "./history.js";
const VP="vp0",q=sql=>VQ.q(sql,{viewportId:VP});
const layout=Widgets.createLayout(document.body,{reserveTitlebar:true,content:Widgets.SplitLeftRight({sizeSecond:true,min:400,max:640,initial:"440px",resizerId:"r-side",second:{id:"side-pane",adopt:"#sidePane"},
  first:Widgets.SplitTopBottom({sizeSecond:true,id:"strip",min:110,max:520,initial:"286px",resizerId:"r-strip",second:{id:"strip-pane",adopt:"#stripPane"},
    first:Widgets.SplitLeftRight({sizeSecond:true,id:"plan",min:260,initial:"48%",proportional:true,resizerId:"r-plan",first:{id:"stage",viewport:true,viewportId:VP},second:{id:"plan-pane",adopt:"#plan"}})})})});
const $=s=>document.querySelector(s);

/* ---------- 3D: the same colours in VIM Flex's own view */
const at={viewportId:VP},G={viewportId:VP,group:'compliance',priority:10};let D=null,job=0,hides=false;
const RGBA=(state,el)=>{const n=parseInt(view.color(state).slice(1),16);return[n>>16,n>>8&255,n&255,state==='met'&&!el?70:255]};   // what meets the target is see-through, so what is short shows
async function look(L){const j=++job,by=new Map(),hidden=[...L.gone||[]].filter(i=>i>=0),shown=L.shown.filter(i=>i>=0),el=L.el!=null&&L.el>=0?L.el:null;   // below zero: an element this file no longer has
  for(const[id,c]of L.colors){if(id<0) continue;if(!by.has(c)) by.set(c,[]);by.get(c).push(id)}
  try{
    if(hidden.length||hides){await VimFlex.scene.visibility.set({hidden:hidden.length?hidden:null},{viewportId:VP,group:'compliance'});hides=hidden.length>0;if(j!==job) return}   // what an earlier version did not have yet
    await VimFlex.scene.colors.set([...by].map(([c,l])=>({color:RGBA(c,!L.whole),elements:l})),G);if(j!==job) return;
    if(el!=null) await VimFlex.scene.selection.setElements({viewportId:VP,elements:[el],gesture:'replace'});else await VimFlex.scene.selection.clear(at)
    if(j!==job) return;
    // the selection makes the host isolate on its own a moment later, so what is shown is written after it, and once more
    const show=()=>L.whole?VimFlex.scene.visibility.showAll(at):VimFlex.scene.visibility.set({isolated:shown},at);
    await show();setTimeout(()=>{if(j===job) show().catch(()=>{})},450);
    if(!L.frame) return;                                                      // a click in 3D or on the plan moves nothing
    if(L.whole) await VimFlex.scene.camera.frame(at);else if(shown.length) await VimFlex.scene.camera.frameElements(shown,at)
  }catch(x){note('The 3D view could not follow this selection.','warn');console.error(x)}}
const view=window.ComplianceView.mount({select:(el,o)=>DS.createSelect(el,o),look:L=>void look(L),idOf:i=>D&&D.rev[i]?String(D.rev[i]):'',levelsNote:true,changed:()=>verbar()});
VimFlex.scene.selection.onPick(e=>{if(!D||e.viewportId&&e.viewportId!==VP||e.element==null) return;view.select(e.element)});
VimFlex.scene.selection.onPickMiss(()=>{if(D) view.select(null)});

/* ---------- earlier versions of the open model */
let adding='',stale=[],verNote='';
const addBtn=DS.createButton($('#verHost'),{label:'Add an earlier version',onClick:()=>void addVersion()}),againBtn=DS.createButton($('#verHost'),{label:'Check them again',onClick:()=>void again()}),dropBtn=DS.createButton($('#verHost'),{label:'Remove this version',onClick:()=>void dropVersion()});
const settings=()=>History.settingsOf(F,O,W);
function verbar(){const v=D&&view.state().version,old=v&&v.i<v.n-1;$('#verbar').hidden=!D;addBtn.setDisabled(!!adding);
  againBtn.setVisible(stale.length>0&&!adding);dropBtn.setVisible(!!old&&!adding);againBtn.setLabel(stale.length===1?'Check it again':'Check them again');
  $('#verText').className=verNote&&!adding?'bad':'';
  $('#verText').textContent=adding||verNote||(stale.length?`${stale.length===1?stale[0].file+' was':stale.length+' earlier versions were'} checked with another plan, levels or firms.`:'')}
async function showVersions(){const d=D;let r;try{r=await History.attach(d,await settings())}catch(x){console.error(x);verNote='The earlier versions could not be read.';r={stale:[]}}
  if(d!==D) return false;stale=r.stale;if(!layout.userResized('strip')) layout.setSize('strip',d.versions?460:330);return true}
async function addFiles(files,failed){const j=run,d=D,with_={F,O,W},set=await settings();verNote='';let file='';
  try{for(const p of files){file=p;await History.add({path:p,open:model,D:d,settings:set,check:a=>check({...with_,...a}),say:t=>{if(j===run){adding=t;verbar()}}});if(j!==run) return}}
  catch(x){if(j!==run) return;verNote=x&&x.plain?x.message:failed(String(file).split(/[\\/]/).pop());console.error(x)}
  finally{adding='';verbar()}
  if(j===run&&await showVersions()){const p=plans;view.setData(d);if(p) view.setPlans(p);verbar()}}
async function addVersion(){let p;try{p=await VimFlex.app.pickFile('vim')}catch(x){console.error(x);verNote='The file could not be opened.';return verbar()}if(p&&D) await addFiles([p],f=>f+' could not be checked.')}
const again=()=>addFiles(stale.map(r=>r.path),f=>f+' could not be checked again. If it was moved, add it from where it is now.');
async function dropVersion(){const v=view.state().version,d=D;try{await History.remove(v)}catch(x){console.error(x);verNote='This version could not be removed.';return verbar()}if(await showVersions()){const p=plans;view.setData(d);if(p) view.setPlans(p);verbar()}}

/* ---------- the plan file and the model */
let F=null,O=null,W=null,model='',run=0,plans=null,picked=0;
const note=(t,tone)=>{$('#note').textContent=t||'';$('#note').className=tone||'';$('#note').hidden=!t};
function idle(){const ready=!!D;$('#side').hidden=!ready;$('#start').hidden=ready||!!busyText;$('#busy').hidden=!busyText;$('#busy').textContent=busyText;
  $('#startText').textContent=!model?'Open a model first.':'Make the plan in the BEP Builder. On its last step, press Requirement file (JSON). Then open that file here.';
  openBtn.setDisabled(!model||!!busyText);openBtn.setLabel&&openBtn.setLabel(F?'Open another plan':'Open the plan');$('#planName').textContent=F?F.plan.name:'No plan open'}
let busyText='';const busy=t=>{busyText=t;idle()};
const openBtn=DS.createButton($('#openHost'),{label:'Open the plan',variant:'primary',onClick:()=>void openPlan()});
async function openPlan(){let path;try{path=await VimFlex.app.pickFile({extension:'json',formatName:'BEP Builder requirement file'})}catch(x){note('The file could not be opened.','bad');console.error(x);return}
  if(path) await usePlan(path)}
async function usePlan(path){let text='';
  try{const t=await q("SELECT content AS c FROM read_text('"+String(path).replace(/\\/g,'/').replace(/'/g,"''")+"')");text=t.rowCount?String(t.column('c').get(0)):''}catch(x){note('The file could not be read.','bad');console.error(x);return}
  let L=null;try{L=JSON.parse(text)}catch(x){}
  if(L&&L.format==='openbep-organized-levels'){const bad=window.OrganizedLevels.problem(L);if(bad||!F){note(bad||'Open the plan first, then the organized levels.','bad');return}O=L;History.keepFiles({F,O,W,model});await runCheck();return}
  if(L&&L.format==='openbep-firms'){const bad=window.OpenbepFirms.problem(L);if(bad||!F){note(bad||'Open the plan first, then the firms.','bad');return}W=L;History.keepFiles({F,O,W,model});await runCheck();return}
  const r=readRequirementFile(text);if(r.error){note(r.error,'bad');return}
  picked++;F=r.F;History.keepFiles({F,O,W,model});await runCheck()}
// Nothing of an earlier result may stay on screen: not the panel, the plan, or the colours in 3D.
function reset(){const had=!!D;D=null;plans=null;stale=[];verNote=adding='';job++;view.setData(null);window.__compliance=null;verbar();
  if(had&&model) void(async()=>{const j=job;try{await VimFlex.scene.colors.clear(G);if(j!==job) return;if(hides){hides=false;await VimFlex.scene.visibility.set({hidden:null},{viewportId:VP,group:'compliance'});if(j!==job) return}await VimFlex.scene.selection.clear(at);if(j===job) await VimFlex.scene.visibility.showAll(at)}catch(x){console.error(x)}})()}
// A project remembers its plan, levels and firms, so its versions can be shown when it is opened again.
async function recall(){const m=model,n=picked,k=await History.keptFiles();if(m!==model||n!==picked) return;if(k){F=k.F;if(History.samePath(k.model,m)){O=k.O||null;W=k.W||null}}await runCheck()}
async function runCheck(){if(!F||!model) return idle();const j=++run;reset();note('');busy('Reading the model');
  try{
    if(((await VimFlex.vimFiles.list())||[]).length>1) throw plain('This page checks one .vim at a time. Open a single model.');
    const file=model.split(/[\\/]/).pop(),t0=performance.now(),d=await check({F,O,W,q,path:model,fileName:file,say:t=>{if(j===run) busy(t)}});if(j!==run) return;
    D=d;if(!await showVersions()||j!==run) return;busy('');view.setData(D);verbar();window.__compliance={D,ms:Math.round(performance.now()-t0)};
    // the floor plans are cut from the same file while the results are already on screen
    window.FloorPlan.build({read:d.links.read,key:'index',only:O?d.floors.map(f=>f.name):null,renamed:O&&d.organized.renamed}).then(p=>p,x=>{console.error(x);return{error:true,floors:[]}}).then(p=>{if(j!==run) return;view.setPlans(plans=p);layout.setCollapsed('plan',!!p.tooBig);if(p.tooBig&&$('#note').hidden) note('This model is too large for floor plans.')});
  }catch(x){if(j!==run) return;if(x&&x.levels&&O){O=null;History.keepFiles({F,O,W,model});const p=runCheck(),k=run;await p;if(run===k) note(x.message,'warn');return}reset();busy('');note(x&&x.plain?x.message:'This model could not be checked against the plan.','bad');console.error(x)}}
Widgets.createWorkflowShell({viewport:layout.viewport,viewportId:VP,controlBar:true,
  onModelLoaded:(vp,path)=>{if(vp&&vp.id===History.ASIDE) return;const other=String(path||'')!==model;if(other) O=W=null;model=String(path||'');note('');idle();void(other?recall():runCheck())},
  onModelEmpty:()=>{run++;O=W=null;model='';reset();busyText='';note('');idle()}});
idle();window.__compliancePage={usePlan,addFiles:p=>addFiles(p,f=>f+' could not be checked.')};
