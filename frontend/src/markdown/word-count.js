export function markdownWordCount(root){
  const walker=root.ownerDocument.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
    acceptNode(node){
      if(node.nodeType===Node.TEXT_NODE)return NodeFilter.FILTER_ACCEPT;
      return node.matches('.vditor-ir__marker,[data-type="img"],[data-type="code-block"]>.vditor-ir__preview,script,style,button,[hidden]')
        ?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_SKIP;
    }
  });
  let count=0;
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    count+=node.data.match(/[\p{L}\p{Nd}]/gu)?.length??0;
  }
  return count+' 字';
}
