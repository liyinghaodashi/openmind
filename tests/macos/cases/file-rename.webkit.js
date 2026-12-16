try{
  const assert=(ok,message)=>{if(!ok)throw new Error(message)};
  const fixture=window.__fileDragFixture,dialog=$('rename-file-dialog'),input=$('rename-file-name');
  const open=async()=>{
    markdown.editable.focus();
    markdown.editable.dispatchEvent(new KeyboardEvent('keydown',{key:'F6',shiftKey:true,bubbles:true,cancelable:true}));
    await new Promise(resolve=>setTimeout(resolve,30));
    assert(dialog.open&&document.activeElement===input,'Shift+F6 should focus the file name');
  };
  const closed=()=>new Promise(resolve=>dialog.addEventListener('close',resolve,{once:true}));
  await openDocument('根.md');
  let reads=0;
  const getValue=markdown.editor.getValue.bind(markdown.editor);
  markdown.editor.getValue=()=>{reads++;return getValue()};
  await open();
  assert(!reads&&!markdown.readOnly,'Opening rename should not serialize or disable the document');
  const cancelled=closed();
  dialog.querySelector('[data-cancel]').click();await cancelled;
  assert(!reads&&!state.navigating,'Cancel should leave the document untouched');
  native.RenameDocument=async(path,name)=>{
    const snapshot=fixture.documents.get(path);
    fixture.calls.push(['rename',path]);
    fixture.documents.delete(path);fixture.documents.set(name,snapshot);
    fixture.current=snapshot.path=name;snapshot.version++;
    return {path:name,snapshot:structuredClone(snapshot)};
  };
  const first=markdown.editable.firstElementChild;
  markdown.editable.querySelector('p').append('尚未同步');
  await open();
  const renamed=closed();
  input.value='新名称.md';dialog.querySelector('form').requestSubmit();await renamed;
  assert(fixture.calls.map(call=>call[0]).join(',')==='save,rename'&&state.snapshot.source.includes('尚未同步'),'Save before rename');
  assert(markdown.path==='新名称.md'&&markdown.editable.firstElementChild===first&&!markdown.readOnly,'Reuse the editor for a name-only change');
  window.webkit.messageHandlers.result.postMessage({passed:true,message:'PASS: Shift+F6, cancel, save and rename'});
}catch(error){window.webkit.messageHandlers.result.postMessage({passed:false,message:'FAIL: '+error.message+'\n'+error.stack})}
