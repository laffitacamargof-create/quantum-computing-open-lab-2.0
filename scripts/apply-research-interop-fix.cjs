'use strict';
// Idempotency guard for the committed research interop patch. Run from repository root.
const fs=require('node:fs');
const required={
'quolab-nexus-quantum-notebook.html':['NB-ANGLE-QUEUE','NB-ANGLE-RECOVERY'],
'quolab-nexus-architect.html':['OL-ANGLE-QUEUE','OL-ANGLE-RECOVERY','OL-NO-MUTATE','OL-ACCEPT-BOTH'],
'index.html':['SH-VISIBLE-REJECT','SH-BACK'],
'quolab-nexus-circuit-researcher.html':['RS-BACK-BTN','RS-BACK-SHOW','RS-BACK-HANDLER','RS-LOAD-ERROR']
};
let failed=false;
for(const [file,markers] of Object.entries(required)){
 if(!fs.existsSync(file)){console.error('FALTA '+file);failed=true;continue;}
 const text=fs.readFileSync(file,'utf8');
 for(const marker of markers){const ok=text.includes(marker);console.log((ok?'YA ESTABA ':'FALTA     ')+file+' · '+marker);if(!ok)failed=true;}
}
if(failed)process.exitCode=1;else console.log('APLICADO: los marcadores del parche están presentes.');
