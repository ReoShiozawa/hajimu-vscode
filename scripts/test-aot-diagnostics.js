const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {parseAotDiagnostics} = require('../out/aotDiagnosticParser');
const source = '日本😀a\r\n表示(1)\n';
const base = {
    schema:'hajimu.aot.diagnostics.v1',
    source_sha256:createHash('sha256').update(source).digest('hex'),
    column_encoding:'utf8-byte',
    diagnostics:[{code:'AOT_RANGE',line:1,column:7,end_column:11}]
};
const read = (obj, text=source)=>parseAotDiagnostics(JSON.stringify(obj),text);
assert.deepEqual(read(base).map(x=>[x.line,x.start,x.end,x.code]),[[0,2,4,'AOT_RANGE']]);
assert.deepEqual(read({...base,column_encoding:'utf16',diagnostics:[{...base.diagnostics[0],column:3,end_column:5}]}).map(x=>[x.start,x.end]),[[2,4]]);
assert.deepEqual(read({...base,column_encoding:'codepoint',diagnostics:[{...base.diagnostics[0],column:3,end_column:4}]}).map(x=>[x.start,x.end]),[[2,4]]);
assert.throws(()=>read(base,source+' '));
assert.throws(()=>read({...base,diagnostics:[{...base.diagnostics[0],column:8}]}));
assert.throws(()=>read({...base,column_encoding:'utf16',diagnostics:[{...base.diagnostics[0],column:4,end_column:5}]}));
assert.throws(()=>read({...base,diagnostics:[{...base.diagnostics[0],line:999}]}));
assert.throws(()=>read({...base,diagnostics:[{...base.diagnostics[0],code:'__proto__'}]}));
assert.throws(()=>read({...base,diagnostics:[{...base.diagnostics[0],message:'untrusted markup'}]}));
assert.throws(()=>read({...base,diagnostics:Array(257).fill(base.diagnostics[0])}));
assert.throws(()=>read({...base,source_sha256:'0'.repeat(64)}));
const unlocated={code:'AOT_TYPE',line:null,column:null,end_column:null};
assert.deepEqual(read({...base,diagnostics:[unlocated]}).map(x=>[x.line,x.start,x.end]),[[null,null,null]]);
assert.throws(()=>read({...base,diagnostics:[{...unlocated,column:1}]}));
console.log('AOT diagnostics parser: passed digest, byte/UTF-16/codepoint, stale source, strict schema and bounds');
