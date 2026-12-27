(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const rtlButton = document.getElementById("rtlButton");
  const ltrButton = document.getElementById("ltrButton");
  const directionStatus = document.getElementById("directionStatus");
  const boldButton = document.getElementById("boldButton");
  const italicButton = document.getElementById("italicButton");
  const underlineButton = document.getElementById("underlineButton");
  const undoButton = document.getElementById("undoButton");
  const redoButton = document.getElementById("redoButton");
  const fontSizeSelect = document.getElementById("fontSizeSelect");
  const lineHeightSelect = document.getElementById("lineHeightSelect");
  const alignmentButtons = {
    right: document.getElementById("alignRightButton"),
    center: document.getElementById("alignCenterButton"),
    left: document.getElementById("alignLeftButton"),
    justify: document.getElementById("alignJustifyButton")
  };
  let savedRange = null;
  const HISTORY_LIMIT = 100;
  let history = [];
  let historyIndex = -1;

  function updateHistoryButtons() {
    undoButton.disabled = historyIndex <= 0;
    redoButton.disabled = historyIndex >= history.length - 1;
  }

  function saveHistory() {
    const snapshot = editor.innerHTML;
    if (history[historyIndex] === snapshot) return;
    history = history.slice(0, historyIndex + 1);
    history.push(snapshot);
    if (history.length > HISTORY_LIMIT) history.shift();
    historyIndex = history.length - 1;
    updateHistoryButtons();
  }

  function restoreHistory(index) {
    if (index < 0 || index >= history.length || index === historyIndex) return;
    historyIndex = index;
    editor.innerHTML = history[historyIndex];
    savedRange = null;
    editor.focus();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    savedRange = range.cloneRange();
    updateHistoryButtons();
  }

  // Finish the word currently being typed before moving through history.
  function flushHistory() {
    saveHistory();
  }

  function undo() {
    flushHistory();
    restoreHistory(historyIndex - 1);
  }

  function redo() {
    flushHistory();
    restoreHistory(historyIndex + 1);
  }

  undoButton.addEventListener("mousedown", event => event.preventDefault());
  redoButton.addEventListener("mousedown", event => event.preventDefault());
  undoButton.addEventListener("click", undo);
  redoButton.addEventListener("click", redo);

  document.addEventListener("keydown", event => {
    if (document.activeElement !== editor && !editor.contains(document.activeElement)) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      event.shiftKey ? redo() : undo();
    } else if (key === "y") {
      event.preventDefault();
      redo();
    }
  });

  function rememberSelection() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    if (editor.contains(selection.anchorNode) && editor.contains(selection.focusNode)) {
      savedRange = range.cloneRange();
    }
  }

  function restoreSelection() {
    if (!savedRange || !editor.contains(savedRange.commonAncestorContainer)) {
      editor.focus();
      return false;
    }

    editor.focus();
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(savedRange.cloneRange());
    return true;
  }

  function applyInlineStyle(property, value, command) {
    restoreSelection();

    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0).cloneRange();
    if (range.collapsed) {
      // Preserve the selected format for text typed at the current caret.
      document.execCommand(command, false, value);
      rememberSelection();
      return;
    }

    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;

    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !range.intersectsNode(node)) continue;

      const startOffset = range.startContainer === node ? range.startOffset : 0;
      const endOffset = range.endContainer === node ? range.endOffset : node.nodeValue.length;
      if (endOffset > startOffset) textNodes.push({ node, startOffset, endOffset });
    }

    const wrappers = [];
    // Process backwards so text splitting never changes offsets of remaining nodes.
    for (let i = textNodes.length - 1; i >= 0; i--) {
      const item = textNodes[i];
      let selectedNode = item.node;

      if (item.endOffset < selectedNode.nodeValue.length) {
        selectedNode.splitText(item.endOffset);
      }
      if (item.startOffset > 0) {
        selectedNode = selectedNode.splitText(item.startOffset);
      }

      const span = document.createElement("span");
      span.style.setProperty(property, value);
      selectedNode.parentNode.insertBefore(span, selectedNode);
      span.appendChild(selectedNode);
      wrappers.push(span);
    }

    if (!wrappers.length) return;

    wrappers.reverse();
    const updatedRange = document.createRange();
    updatedRange.setStartBefore(wrappers[0]);
    updatedRange.setEndAfter(wrappers[wrappers.length - 1]);

    selection.removeAllRanges();
    selection.addRange(updatedRange);
    savedRange = updatedRange.cloneRange();
    editor.focus();
    saveHistory();
  }


  const RECENT_KEY="pixel-writer-recent-colors-v1",defaults=["#292a25","#fff1a8","#f5c84c","#e7f0ff","#d9ead3"],clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const norm=v=>{let s=v.trim().replace(/^#/,"");if(/^[0-9a-f]{3}$/i.test(s))s=s.split("").map(x=>x+x).join("");return /^[0-9a-f]{6}$/i.test(s)?"#"+s.toLowerCase():null};
  const parse=v=>{let h=norm(v);if(h)return h;let m=v.trim().match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i);if(!m)return null;let a=m.slice(1).map(Number);return a.some(n=>n>255)?null:"#"+a.map(n=>n.toString(16).padStart(2,"0")).join("")};
  const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),rgbText=h=>"rgb("+rgb(h).join(", ")+")";
  const toHsv=h=>{let [r,g,b]=rgb(h).map(x=>x/255),M=Math.max(r,g,b),m=Math.min(r,g,b),d=M-m,H=0;if(d){if(M===r)H=((g-b)/d)%6;else if(M===g)H=(b-r)/d+2;else H=(r-g)/d+4;H=(H*60+360)%360}return{h:H,s:M?d/M:0,v:M}};
  const toHex=(h,s,v)=>{let C=v*s,X=C*(1-Math.abs((h/60)%2-1)),m=v-C,a=h<60?[C,X,0]:h<120?[X,C,0]:h<180?[0,C,X]:h<240?[0,X,C]:h<300?[X,0,C]:[C,0,X];return "#"+a.map(n=>Math.round((n+m)*255).toString(16).padStart(2,"0")).join("")};
  let recent=(()=>{try{return [...new Set([...JSON.parse(localStorage.getItem(RECENT_KEY)||"[]"),...defaults].filter(norm))].slice(0,12)}catch{return defaults}})();
  function rememberColor(h){recent=[h,...recent.filter(x=>x!==h)].slice(0,12);try{localStorage.setItem(RECENT_KEY,JSON.stringify(recent))}catch{}}
  function setupPicker(id,initial,property,command){
    const w=document.querySelector('[data-picker="'+id+'"]'),trigger=w.querySelector(".picker-trigger"),pop=w.querySelector(".color-popover"),plane=w.querySelector(".color-plane"),cursor=w.querySelector(".color-plane-cursor"),hue=w.querySelector(".hue-slider"),hex=w.querySelector(".hex-input"),rgbField=w.querySelector(".rgb-input"),preview=w.querySelector(".picker-preview"),value=w.querySelector(".picker-preview-value"),recentBox=w.querySelector(".recent-colors");
    let current=initial,draft=initial,hsv=toHsv(initial);
    function paint(){plane.style.backgroundImage="linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl("+hsv.h+" 100% 50%))";cursor.style.left=hsv.s*100+"%";cursor.style.top=(1-hsv.v)*100+"%";hue.value=Math.round(hsv.h);hex.value=draft.toUpperCase();rgbField.value=rgbText(draft);preview.style.setProperty("--swatch",draft);value.textContent=draft.toUpperCase();trigger.querySelector(".picker-trigger-swatch").style.setProperty("--swatch",current)}
    function set(h){draft=h;hsv=toHsv(h);paint()}
    function drawRecent(){recentBox.replaceChildren();recent.forEach(h=>{let b=document.createElement("button");b.type="button";b.className="recent-color";b.style.setProperty("--swatch",h);b.title=h;b.setAttribute("aria-label","انتخاب "+h);b.onclick=()=>set(h);recentBox.append(b)})}
    function close(){pop.hidden=true;trigger.setAttribute("aria-expanded","false")}
    function open(){rememberSelection();document.querySelectorAll(".color-popover:not([hidden])").forEach(p=>{p.hidden=true;p.closest(".color-picker-wrap").querySelector(".picker-trigger").setAttribute("aria-expanded","false")});draft=current;hsv=toHsv(current);paint();drawRecent();pop.hidden=false;trigger.setAttribute("aria-expanded","true")}
    trigger.addEventListener("pointerdown",rememberSelection);trigger.addEventListener("mousedown",e=>{e.preventDefault();rememberSelection()});trigger.onclick=()=>pop.hidden?open():close();
    w.querySelector(".picker-close").onclick=close;w.querySelector(".picker-cancel").onclick=close;
    w.querySelector(".picker-apply").onclick=()=>{current=draft;rememberColor(current);applyInlineStyle(property,current,command);close()};
    w.querySelector(".save-color-button").onclick=()=>{rememberColor(draft);drawRecent()};
    function move(e){let r=plane.getBoundingClientRect();hsv.s=clamp((e.clientX-r.left)/r.width,0,1);hsv.v=1-clamp((e.clientY-r.top)/r.height,0,1);draft=toHex(hsv.h,hsv.s,hsv.v);paint()}
    plane.onpointerdown=e=>{plane.setPointerCapture(e.pointerId);move(e)};plane.onpointermove=e=>{if(plane.hasPointerCapture(e.pointerId))move(e)};
    hue.oninput=()=>{hsv.h=+hue.value;draft=toHex(hsv.h,hsv.s,hsv.v);paint()};
    hex.oninput=()=>{let h=norm(hex.value);if(h)set(h)};hex.onchange=()=>{let h=norm(hex.value);if(h)set(h);else paint()};
    rgbField.onchange=()=>{let h=parse(rgbField.value);if(h)set(h);else paint()};paint();
  }
  setupPicker("textColorPicker","#292a25","color","foreColor");setupPicker("highlightColorPicker","#fff1a8","background-color","hiliteColor");
  document.addEventListener("pointerdown",e=>{if(!e.target.closest(".color-picker-wrap"))document.querySelectorAll(".color-popover:not([hidden])").forEach(p=>{p.hidden=true;p.closest(".color-picker-wrap").querySelector(".picker-trigger").setAttribute("aria-expanded","false")})});
  document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll(".color-popover:not([hidden])").forEach(p=>{p.hidden=true;p.closest(".color-picker-wrap").querySelector(".picker-trigger").setAttribute("aria-expanded","false")})});

  function selectedBlocks() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return [editor];
    const range = selection.getRangeAt(0);
    const blockTags = new Set(["P", "DIV", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE"]);
    if (range.collapsed) {
      let node = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement;
      while (node && node !== editor && !blockTags.has(node.tagName)) node = node.parentElement;
      return node && node !== editor ? [node] : [editor];
    }
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_ELEMENT);
    const blocks = [];
    let node;
    while ((node = walker.nextNode())) {
      if (blockTags.has(node.tagName) && range.intersectsNode(node)) blocks.push(node);
    }
    return blocks.length ? blocks : [editor];
  }

  function updateAlignmentState() {
    const states = {
      right: document.queryCommandState("justifyRight"),
      center: document.queryCommandState("justifyCenter"),
      left: document.queryCommandState("justifyLeft"),
      justify: document.queryCommandState("justifyFull")
    };
    Object.entries(alignmentButtons).forEach(([name, button]) => {
      const active = Boolean(states[name]);
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function applyAlignment(alignment) {
    restoreSelection();
    const commands = { right: "justifyRight", center: "justifyCenter", left: "justifyLeft", justify: "justifyFull" };
    document.execCommand(commands[alignment], false, null);
    updateAlignmentState();
    rememberSelection();
  }

  Object.entries(alignmentButtons).forEach(([alignment, button]) => {
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => applyAlignment(alignment));
  });

  lineHeightSelect.addEventListener("mousedown", rememberSelection);
  lineHeightSelect.addEventListener("change", () => {
    restoreSelection();
    selectedBlocks().forEach(block => block.style.lineHeight = lineHeightSelect.value);
    saveHistory();
    rememberSelection();
    editor.focus();
  });

  function setDirection(direction) {
    const isRtl = direction === "rtl";
    editor.setAttribute("dir", direction);
    editor.style.textAlign = isRtl ? "right" : "left";
    rtlButton.classList.toggle("is-active", isRtl);
    ltrButton.classList.toggle("is-active", !isRtl);
    rtlButton.setAttribute("aria-pressed", String(isRtl));
    ltrButton.setAttribute("aria-pressed", String(!isRtl));
    directionStatus.textContent = isRtl ? "جهت نوشتار: راست‌به‌چپ" : "جهت نوشتار: چپ‌به‌راست";
    editor.focus();
  }

  function runFormat(command, button) {
    restoreSelection();
    document.execCommand(command, false, null);
    button.classList.toggle("is-active", document.queryCommandState(command));
    button.setAttribute("aria-pressed", String(document.queryCommandState(command)));
    rememberSelection();
  }

  [boldButton, italicButton, underlineButton].forEach((button) => {
    button.addEventListener("mousedown", (event) => event.preventDefault());
  });
  boldButton.addEventListener("click", () => runFormat("bold", boldButton));
  italicButton.addEventListener("click", () => runFormat("italic", italicButton));
  underlineButton.addEventListener("click", () => runFormat("underline", underlineButton));

  fontSizeSelect.addEventListener("mousedown", rememberSelection);

  fontSizeSelect.addEventListener("change", () => {
    restoreSelection();
    document.execCommand("fontSize", false, "7");
    editor.querySelectorAll('font[size="7"]').forEach((node) => {
      const span = document.createElement("span");
      span.style.fontSize = fontSizeSelect.value + "px";
      while (node.firstChild) span.appendChild(node.firstChild);
      node.replaceWith(span);
    });
    saveHistory();
    rememberSelection();
  });

  editor.addEventListener("keyup", () => {
    rememberSelection();
    updateAlignmentState();
    boldButton.classList.toggle("is-active", document.queryCommandState("bold"));
    italicButton.classList.toggle("is-active", document.queryCommandState("italic"));
    underlineButton.classList.toggle("is-active", document.queryCommandState("underline"));
  });
  document.addEventListener("selectionchange", rememberSelection);
  editor.addEventListener("mouseup", rememberSelection);
  editor.addEventListener("input", (event) => {
    rememberSelection();

    // Create one history step per completed word, not per pause between keystrokes.
    // Whitespace and line breaks mark the end of a word; pasted text is one step.
    const isWordBoundary =
      (event.inputType === "insertText" && typeof event.data === "string" && /\s/.test(event.data)) ||
      event.inputType === "insertParagraph" ||
      event.inputType === "insertLineBreak" ||
      event.inputType === "insertFromPaste";

    if (isWordBoundary) saveHistory();
  });

  rtlButton.addEventListener("click", () => setDirection("rtl"));
  ltrButton.addEventListener("click", () => setDirection("ltr"));

  editor.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = (event.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, text);
    saveHistory();
  });

  saveHistory();
  setDirection("rtl");
})();
