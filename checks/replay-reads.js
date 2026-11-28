const fs=require('fs'),root=process.argv[2]||require("path").join(__dirname,"..");const parser=require(root+'/src/core/parser.js');
const dir=root+'/checks/reads';const latest={};
for(const f of fs.readdirSync(dir).sort()){const m=f.match(/-(S\d\d)-/);if(m)latest[m[1]]=f;}
const eng={};let secs=[];
for(const k of Object.keys(latest).sort()){const r=JSON.parse(fs.readFileSync(dir+'/'+latest[k]));eng[r.engine]=(eng[r.engine]||0)+1;secs.push(r.seconds);
 const d=parser.parse(r.lines);
 console.log(k+' ['+r.lines.length+' lines] title='+JSON.stringify(d.title)+' reward='+d.credits+' box='+d.containerSize+' total='+d.quantity+(d.allDelivered?' ALLDELIVERED':''));
 for(const l of d.lines||[])console.log('     '+l.qty+' '+l.cargo+' : '+l.from+' > '+l.to);
 const w=d.warnings.filter(x=>!/paragraph was not readable|Container size not found/.test(x));if(w.length)console.log('     ! '+w.map(x=>x.slice(0,90)).join(' | '));}
console.log(eng,'seconds min/max',Math.min(...secs),Math.max(...secs));
