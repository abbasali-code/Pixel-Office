(() => {
  "use strict";

  const editor = document.getElementById("writingArea");
  const rtlButton = document.getElementById("rtlButton");
  const ltrButton = document.getElementById("ltrButton");
  const directionStatus = document.getElementById("directionStatus");
  const documentTitleInput = document.getElementById("documentTitle");
  const documentSaveStatus = document.getElementById("documentSaveStatus");
  const documentLastEdited = document.getElementById("documentLastEdited");
  const newDocumentButton = document.getElementById("newDocumentButton");
  const recentDocumentsButton = document.getElementById("recentDocumentsButton");
  const recentDocumentsPopover = document.getElementById("recentDocumentsPopover");
  const recentDocumentsList = document.getElementById("recentDocumentsList");
  const recentDocumentsEmpty = document.getElementById("recentDocumentsEmpty");
  const pageBreakButton = document.getElementById("pageBreakButton");
  if (pageBreakButton) pageBreakButton.disabled = true;

  // Wait for the saved local document before accepting new edits.
  editor.setAttribute("contenteditable", "false");
  editor.setAttribute("aria-disabled", "true");
  documentTitleInput.disabled = true;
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
  const bulletListButton = document.getElementById("bulletListButton");
  const numberedListButton = document.getElementById("numberedListButton");
  const outdentButton = document.getElementById("outdentButton");
  const indentButton = document.getElementById("indentButton");
  let savedRange = null;
  let savedSelectionBookmark = null;
  let pickerSelectionLocked = false;

  // Word-based history engine.
  const HISTORY_LIMIT = 100;
  let history = [];
  let historyIndex = -1;
  let inputStartState = null;
  let lastObservedState = null;
  let isRestoringHistory = false;
  let isProgrammaticInput = false;
  let isDeleting = false;
  let paginationFrame = 0;

  function nodePath(node) {
    if (node === editor) return [];
    const path = [];
    while (node && node !== editor) {
      const parent = node.parentNode;
      if (!parent) return null;
      path.unshift(Array.prototype.indexOf.call(parent.childNodes, node));
      node = parent;
    }
    return node === editor ? path : null;
  }

  function nodeFromPath(path) {
    if (!Array.isArray(path)) return null;
    let node = editor;
    for (const index of path) {
      if (!node.childNodes || !node.childNodes[index]) return null;
      node = node.childNodes[index];
    }
    return node;
  }

  function captureSelectionState() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    if (
      (selection.anchorNode !== editor && !editor.contains(selection.anchorNode)) ||
      (selection.focusNode !== editor && !editor.contains(selection.focusNode))
    ) return null;

    const anchorPath = nodePath(selection.anchorNode);
    const focusPath = nodePath(selection.focusNode);
    if (!anchorPath || !focusPath) return null;

    return {
      anchorPath,
      anchorOffset: selection.anchorOffset,
      focusPath,
      focusOffset: selection.focusOffset
    };
  }

  function captureEditorState() {
    return {
      html: editor.innerHTML,
      text: editor.textContent || "",
      selection: captureSelectionState()
    };
  }

  function cloneEditorState(state) {
    return {
      html: state.html,
      text: state.text,
      selection: state.selection ? {
        anchorPath: [...state.selection.anchorPath],
        anchorOffset: state.selection.anchorOffset,
        focusPath: [...state.selection.focusPath],
        focusOffset: state.selection.focusOffset
      } : null
    };
  }

  function htmlWithoutTrailingWhitespace(html) {
    const holder = editor.cloneNode(false);
    holder.innerHTML = html;
    const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let node;
    while ((node = walker.nextNode())) nodes.push(node);

    for (let i = nodes.length - 1; i >= 0; i--) {
      const trimmed = nodes[i].nodeValue.replace(/\s+$/u, "");
      nodes[i].nodeValue = trimmed;
      if (trimmed.length) break;
    }
    return holder.innerHTML;
  }

  function sameExceptTrailingWhitespace(a, b) {
    return a.text.replace(/\s+$/u, "") === b.text.replace(/\s+$/u, "") &&
      htmlWithoutTrailingWhitespace(a.html) === htmlWithoutTrailingWhitespace(b.html);
  }

  function pushHistoryState(state) {
    const last = history[historyIndex];
    if (last && sameExceptTrailingWhitespace(last, state)) return false;

    history = history.slice(0, historyIndex + 1);
    history.push(cloneEditorState(state));
    if (history.length > HISTORY_LIMIT) history.shift();
    historyIndex = history.length - 1;
    updateHistoryButtons();
    return true;
  }

  function hasMeaningfulPendingChange(current, baseline) {
    return Boolean(baseline && !sameExceptTrailingWhitespace(current, baseline));
  }

  function updateHistoryButtons() {
    const current = captureEditorState();
    const baseline = history[historyIndex];
    const pending = hasMeaningfulPendingChange(current, baseline);
    const anyUncommittedChange = Boolean(baseline && current.html !== baseline.html);

    undoButton.disabled = historyIndex <= 0 && !pending;
    redoButton.disabled = historyIndex >= history.length - 1 || anyUncommittedChange;
  }

  function saveHistory() {
    if (window.pixelWriterPagination) window.pixelWriterPagination.paginate();
    const state = captureEditorState();
    pushHistoryState(state);
    lastObservedState = state;
    inputStartState = null;
    updateHistoryButtons();
  }

  function commitCurrentState() {
    const state = captureEditorState();
    pushHistoryState(state);
    lastObservedState = state;
    inputStartState = null;
    updateHistoryButtons();
  }

  function restoreSelectionState(state) {
    const selection = window.getSelection();
    if (!selection) return;

    const anchorNode = state ? nodeFromPath(state.anchorPath) : null;
    const focusNode = state ? nodeFromPath(state.focusPath) : null;

    editor.focus();
    selection.removeAllRanges();

    if (anchorNode && focusNode) {
      const getMaxOffset = node => node.nodeType === Node.TEXT_NODE
        ? (node.nodeValue || "").length
        : node.childNodes.length;
      const anchorOffset = Math.min(state.anchorOffset, getMaxOffset(anchorNode));
      const focusOffset = Math.min(state.focusOffset, getMaxOffset(focusNode));

      try {
        if (typeof selection.setBaseAndExtent === "function") {
          selection.setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset);
        } else {
          const range = document.createRange();
          range.setStart(anchorNode, anchorOffset);
          range.setEnd(focusNode, focusOffset);
          selection.addRange(range);
        }
      } catch {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    } else {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      selection.addRange(range);
    }
    rememberSelection();
  }

  function restoreHistory(index) {
    if (index < 0 || index >= history.length || index === historyIndex) return;

    isRestoringHistory = true;
    const state = history[index];
    historyIndex = index;
    editor.innerHTML = state.html;
    if (window.pixelWriterPagination) window.pixelWriterPagination.restore();
    restoreSelectionState(state.selection);
    if (window.pixelWriterPagination) window.pixelWriterPagination.reflow();
    isRestoringHistory = false;

    lastObservedState = captureEditorState();
    inputStartState = null;
    isDeleting = false;
    updateHistoryButtons();
    updateListButtonStates();
  }

  function undo() {
    commitCurrentState();
    if (historyIndex > 0) restoreHistory(historyIndex - 1);
  }

  function redo() {
    updateHistoryButtons();
    if (redoButton.disabled) return;
    restoreHistory(historyIndex + 1);
  }

  function getInsertedText(beforeText, afterText) {
    const before = Array.from(beforeText);
    const after = Array.from(afterText);
    let prefix = 0;
    while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
      prefix++;
    }

    let suffix = 0;
    while (
      suffix < before.length - prefix &&
      suffix < after.length - prefix &&
      before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
    ) suffix++;

    return after.slice(prefix, after.length - suffix).join("");
  }

  function handleBeforeInput(event) {
    if (isRestoringHistory || isProgrammaticInput) return;

    const type = event.inputType || "";
    if (type === "historyUndo" || type === "historyRedo") {
      event.preventDefault();
      if (type === "historyUndo") undo();
      else redo();
      return;
    }
    const selection = window.getSelection();
    const hasSelectedText = Boolean(
      selection && !selection.isCollapsed &&
      editor.contains(selection.anchorNode) &&
      editor.contains(selection.focusNode)
    );

    if (type.startsWith("delete")) {
      // Treat a run of Backspace/Delete presses as one undoable edit.
      if (!isDeleting) commitCurrentState();
      isDeleting = true;
    } else {
      if (isDeleting) commitCurrentState();
      isDeleting = false;

      // Replacing a selection must preserve the state before replacement.
      if (hasSelectedText || type === "insertFromPaste" || type === "insertFromDrop") {
        commitCurrentState();
      }
    }

    inputStartState = captureEditorState();
  }

  function scheduleParagraphPagination() {
    if (paginationFrame) return;
    paginationFrame = window.requestAnimationFrame(() => {
      paginationFrame = 0;
      if (window.pixelWriterPagination) window.pixelWriterPagination.paginate();
      rememberSelection();
      updateHistoryButtons();
    });
  }

  function handleEditorInput(event) {
    if (isRestoringHistory) return;
    const type = event.inputType || "";

    if (window.pixelWriterPagination) {
      if (type === "insertParagraph" || type === "insertLineBreak") {
        scheduleParagraphPagination();
      } else {
        if (paginationFrame) {
          window.cancelAnimationFrame(paginationFrame);
          paginationFrame = 0;
        }
        window.pixelWriterPagination.paginate();
      }
    }

    const after = captureEditorState();
    if (isProgrammaticInput) {
      lastObservedState = after;
      inputStartState = null;
      updateHistoryButtons();
      return;
    }

    const before = inputStartState || lastObservedState || after;
    const inserted = getInsertedText(before.text, after.text);

    if (type === "insertFromPaste" || type === "insertFromDrop") {
      pushHistoryState(after);
    } else if (type === "insertParagraph" || type === "insertLineBreak") {
      pushHistoryState(after);
    } else if (/\s/u.test(inserted)) {
      // A plain space commits the word that existed immediately before it.
      // If a browser inserts a whole phrase at once, keep that insertion as one step.
      if (/^\s+$/u.test(inserted)) pushHistoryState(before);
      else pushHistoryState(after);
    }

    // Any new edit after Undo invalidates the Redo branch immediately.
    if (historyIndex < history.length - 1 && after.html !== history[historyIndex].html) {
      history = history.slice(0, historyIndex + 1);
    }

    lastObservedState = after;
    inputStartState = null;
    updateHistoryButtons();
    updateListButtonStates();
  }

  undoButton.addEventListener("mousedown", event => event.preventDefault());
  redoButton.addEventListener("mousedown", event => event.preventDefault());
  undoButton.addEventListener("click", undo);
  redoButton.addEventListener("click", redo);

  document.addEventListener("keydown", event => {
    const activeElement = document.activeElement;
    const activeTag = activeElement && activeElement.tagName;
    const editingToolbarField = activeTag === "INPUT" || activeTag === "TEXTAREA";
    const editorContext = !editingToolbarField && (
      activeElement === editor ||
      editor.contains(activeElement) ||
      Boolean(activeElement && activeElement.closest &&
        (activeElement.closest(".editor-toolbar") || activeElement.closest(".topbar-history")))
    );
    if (!editorContext) return;

    if (event.key === "Enter" && event.shiftKey &&
        !event.ctrlKey && !event.metaKey && !event.altKey) {
      const selection = window.getSelection();
      if (selection && selection.anchorNode && editor.contains(selection.anchorNode)) {
        event.preventDefault();
        if (window.pixelWriterPagination) window.pixelWriterPagination.insertPageBreak();
        return;
      }
    }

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

  function nodeIsInsideEditor(node) {
    return Boolean(node && (node === editor || editor.contains(node)));
  }

  function saveSelectionBookmark(range) {
    if (!range || !nodeIsInsideEditor(range.startContainer) ||
        !nodeIsInsideEditor(range.endContainer)) return false;

    savedRange = range.cloneRange();
    savedSelectionBookmark = {
      startContainer: range.startContainer,
      startOffset: range.startOffset,
      endContainer: range.endContainer,
      endOffset: range.endOffset,
      collapsed: range.collapsed
    };
    return true;
  }

  function rememberSelection() {
    if (pickerSelectionLocked) return;

    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    const selectionBelongsToEditor =
      nodeIsInsideEditor(selection.anchorNode) &&
      nodeIsInsideEditor(selection.focusNode);
    const editorHasFocus =
      document.activeElement === editor || editor.contains(document.activeElement);

    // Some browsers collapse the visible selection when a toolbar control
    // receives focus. Never replace a saved text range with that blur-time caret.
    if (selectionBelongsToEditor && (!range.collapsed || editorHasFocus)) {
      saveSelectionBookmark(range);
    }
  }

  function restoreSelection() {
    let range = null;
    const bookmark = savedSelectionBookmark;

    if (bookmark &&
        nodeIsInsideEditor(bookmark.startContainer) &&
        nodeIsInsideEditor(bookmark.endContainer)) {
      try {
        const maxOffset = node => node.nodeType === Node.TEXT_NODE
          ? (node.nodeValue || "").length
          : node.childNodes.length;

        range = document.createRange();
        range.setStart(bookmark.startContainer,
          Math.min(bookmark.startOffset, maxOffset(bookmark.startContainer)));
        range.setEnd(bookmark.endContainer,
          Math.min(bookmark.endOffset, maxOffset(bookmark.endContainer)));
      } catch {
        range = null;
      }
    }

    if (!range && savedRange) {
      const root = savedRange.commonAncestorContainer;
      if (nodeIsInsideEditor(root)) {
        try {
          range = savedRange.cloneRange();
        } catch {
          range = null;
        }
      }
    }

    if (!range) {
      editor.focus();
      return false;
    }

    editor.focus();
    const selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    saveSelectionBookmark(range);
    return true;
  }

  function compareDomPoints(nodeA, offsetA, nodeB, offsetB) {
    const pointA = document.createRange();
    const pointB = document.createRange();
    pointA.setStart(nodeA, offsetA);
    pointA.collapse(true);
    pointB.setStart(nodeB, offsetB);
    pointB.collapse(true);
    return pointA.compareBoundaryPoints(Range.START_TO_START, pointB);
  }

  function getSelectedTextNodes(range) {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const selected = [];
    let node;

    while ((node = walker.nextNode())) {
      const length = node.nodeValue ? node.nodeValue.length : 0;
      if (!length) continue;

      const endsBeforeNode = compareDomPoints(
        range.endContainer, range.endOffset, node, 0
      ) <= 0;
      const startsAfterNode = compareDomPoints(
        range.startContainer, range.startOffset, node, length
      ) >= 0;
      if (endsBeforeNode || startsAfterNode) continue;

      const startOffset = range.startContainer === node ? range.startOffset : 0;
      const endOffset = range.endContainer === node ? range.endOffset : length;
      if (endOffset > startOffset) selected.push({node,startOffset,endOffset});
    }
    return selected;
  }

  function applyInlineStyle(property, value, command) {
    if (!restoreSelection()) return false;
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;

    const range = selection.getRangeAt(0).cloneRange();
    commitCurrentState();

    if (range.collapsed || !range.toString()) {
      const applied = document.execCommand(command, false, value);
      rememberSelection();
      saveHistory();
      return Boolean(applied);
    }

    let textNodes;
    try {
      textNodes = getSelectedTextNodes(range);
    } catch (error) {
      console.error("Pixel Writer: cannot resolve selected text nodes.", error);
      return false;
    }

    if (!textNodes.length) {
      console.warn("Pixel Writer: no text nodes found for the saved selection.");
      return false;
    }

    const wrappers = [];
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
      span.style.setProperty(property,value);
      selectedNode.parentNode.insertBefore(span,selectedNode);
      span.appendChild(selectedNode);
      wrappers.push(span);
    }

    wrappers.reverse();
    const updatedRange = document.createRange();
    updatedRange.setStartBefore(wrappers[0]);
    updatedRange.setEndAfter(wrappers[wrappers.length-1]);

    selection.removeAllRanges();
    selection.addRange(updatedRange);
    saveSelectionBookmark(updatedRange);
    editor.focus();
    saveHistory();
    return true;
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
    function close(){
      pop.hidden=true;
      trigger.setAttribute("aria-expanded","false");
      pickerSelectionLocked=false;
    }
    function open(){
      document.querySelectorAll(".color-popover:not([hidden])").forEach(p=>{
        p.hidden=true;
        p.closest(".color-picker-wrap").querySelector(".picker-trigger").setAttribute("aria-expanded","false");
      });
      draft=current;
      hsv=toHsv(current);
      paint();
      drawRecent();
      pop.hidden=false;
      trigger.setAttribute("aria-expanded","true");
    }
    trigger.addEventListener("pointerdown",()=>{
      rememberSelection();
      pickerSelectionLocked=true;
    },true);
    trigger.addEventListener("mousedown",event=>event.preventDefault());
    pop.addEventListener("mousedown",event=>{
      if(event.target.closest("button")) event.preventDefault();
    });
    trigger.onclick=()=>pop.hidden?open():close();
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
  function closeOpenColorPickers(){
    document.querySelectorAll(".color-popover:not([hidden])").forEach(p=>{
      p.hidden=true;
      p.closest(".color-picker-wrap").querySelector(".picker-trigger").setAttribute("aria-expanded","false");
    });
    pickerSelectionLocked=false;
  }
  document.addEventListener("pointerdown",event=>{
    if(!event.target.closest(".color-picker-wrap")) closeOpenColorPickers();
  });
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape") closeOpenColorPickers();
  });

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
    commitCurrentState();
    document.execCommand(commands[alignment], false, null);
    updateAlignmentState();
    rememberSelection();
    saveHistory();
  }

  Object.entries(alignmentButtons).forEach(([alignment, button]) => {
    button.addEventListener("mousedown", event => event.preventDefault());
    button.addEventListener("click", () => applyAlignment(alignment));
  });

  function currentListItem() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;

    const candidates = [selection.focusNode, selection.anchorNode];
    for (let node of candidates) {
      if (!node) continue;
      if (node.nodeType === Node.TEXT_NODE) node = node.parentElement;
      if (!node || node === editor) continue;
      const item = node.closest ? node.closest("li") : null;
      if (item && editor.contains(item)) return item;
    }
    return null;
  }

  function updateListButtonStates() {
    const item = currentListItem();
    const parentList = item ? item.parentElement : null;
    const isUnordered = parentList && parentList.tagName === "UL";
    const isOrdered = parentList && parentList.tagName === "OL";
    const unorderedActive = item ? Boolean(isUnordered) : Boolean(document.queryCommandState("insertUnorderedList"));
    const orderedActive = item ? Boolean(isOrdered) : Boolean(document.queryCommandState("insertOrderedList"));

    bulletListButton.classList.toggle("is-active", unorderedActive);
    bulletListButton.setAttribute("aria-pressed", String(unorderedActive));
    numberedListButton.classList.toggle("is-active", orderedActive);
    numberedListButton.setAttribute("aria-pressed", String(orderedActive));
  }

  function runParagraphCommand(command) {
    restoreSelection();
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    commitCurrentState();
    document.execCommand(command, false, null);
    rememberSelection();
    saveHistory();
    updateListButtonStates();
    updateAlignmentState();
    editor.focus();
  }

  function indentCurrentListItem(item) {
    const sourceList = item.parentElement;
    if (!sourceList || !["UL", "OL"].includes(sourceList.tagName)) return false;

    const previousItem = item.previousElementSibling;
    if (!previousItem || previousItem.tagName !== "LI") return false;

    let nestedList = Array.from(previousItem.children)
      .find(child => child.tagName === sourceList.tagName);

    if (!nestedList) {
      nestedList = document.createElement(sourceList.tagName.toLowerCase());
      if (sourceList.tagName === "OL" && sourceList.hasAttribute("type")) {
        nestedList.setAttribute("type", sourceList.getAttribute("type"));
      }
      previousItem.appendChild(nestedList);
    }

    nestedList.appendChild(item);
    return true;
  }

  function outdentCurrentListItem(item) {
    const nestedList = item.parentElement;
    const parentItem = nestedList && nestedList.parentElement;
    const outerList = parentItem && parentItem.parentElement;

    if (!nestedList || !parentItem || parentItem.tagName !== "LI" ||
        !outerList || !["UL", "OL"].includes(outerList.tagName)) {
      return false;
    }

    outerList.insertBefore(item, parentItem.nextSibling);
    if (!nestedList.querySelector("li")) nestedList.remove();
    return true;
  }

  function runIndentCommand(direction) {
    restoreSelection();
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;

    const item = currentListItem();
    if (selection.isCollapsed && item) {
      commitCurrentState();
      const changed = direction === "indent"
        ? indentCurrentListItem(item)
        : outdentCurrentListItem(item);

      if (changed) {
        rememberSelection();
        saveHistory();
      } else {
        lastObservedState = captureEditorState();
        inputStartState = null;
        updateHistoryButtons();
      }

      updateListButtonStates();
      editor.focus();
      return;
    }

    runParagraphCommand(direction);
  }

  [bulletListButton, numberedListButton, outdentButton, indentButton].forEach(button => {
    button.addEventListener("mousedown", event => event.preventDefault());
  });
  bulletListButton.addEventListener("click", () => runParagraphCommand("insertUnorderedList"));
  numberedListButton.addEventListener("click", () => runParagraphCommand("insertOrderedList"));
  outdentButton.addEventListener("click", () => runIndentCommand("outdent"));
  indentButton.addEventListener("click", () => runIndentCommand("indent"));

  function insertPlainTextLineBreak() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return false;

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return false;

    const anchor = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
    const block = anchor && anchor.closest(".writer-page-content");
    if (!block) return false;

    // Keep native Enter behavior in semantic structures that need it.
    if (anchor.closest("li, table, td, th, blockquote, pre, h1, h2, h3, h4, h5, h6")) {
      return false;
    }

    const beforeInput = new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertParagraph",
      data: null
    });
    if (!editor.dispatchEvent(beforeInput)) return false;

    try {
      range.deleteContents();
      const newline = document.createTextNode("\n");
      range.insertNode(newline);
      range.setStartAfter(newline);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);

      editor.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: "insertParagraph",
        data: null
      }));
      return true;
    } catch (error) {
      console.error("Pixel Writer: could not insert a normal line break.", error);
      return false;
    }
  }

  editor.addEventListener("keydown", event => {
    if (event.key === "Enter" &&
        !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey &&
        !event.isComposing && event.keyCode !== 229) {
      const selection = window.getSelection();
      if (selection && selection.anchorNode &&
          editor.contains(selection.anchorNode) &&
          !currentListItem()) {
        const node = selection.anchorNode.nodeType === Node.ELEMENT_NODE
          ? selection.anchorNode
          : selection.anchorNode.parentElement;
        if (node && node.closest(".writer-page-content") &&
            !node.closest("table, td, th, blockquote, pre, h1, h2, h3, h4, h5, h6")) {
          event.preventDefault();
          insertPlainTextLineBreak();
          return;
        }
      }
    }

    if (event.key !== "Tab" || !currentListItem()) return;
    event.preventDefault();
    rememberSelection();
    runIndentCommand(event.shiftKey ? "outdent" : "indent");
  });

  lineHeightSelect.addEventListener("mousedown", rememberSelection);
  lineHeightSelect.addEventListener("change", () => {
    restoreSelection();
    commitCurrentState();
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
    commitCurrentState();
    document.execCommand(command, false, null);
    button.classList.toggle("is-active", document.queryCommandState(command));
    button.setAttribute("aria-pressed", String(document.queryCommandState(command)));
    rememberSelection();
    saveHistory();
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
    commitCurrentState();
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
    updateListButtonStates();
    boldButton.classList.toggle("is-active", document.queryCommandState("bold"));
    italicButton.classList.toggle("is-active", document.queryCommandState("italic"));
    underlineButton.classList.toggle("is-active", document.queryCommandState("underline"));
  });
  document.addEventListener("selectionchange", () => {
    rememberSelection();
    const selection = window.getSelection();
    if (selection && selection.anchorNode &&
        (selection.anchorNode === editor || editor.contains(selection.anchorNode))) {
      updateAlignmentState();
      updateListButtonStates();
    }
  });
  editor.addEventListener("mouseup", () => {
    rememberSelection();
    updateAlignmentState();
    updateListButtonStates();
  });
  editor.addEventListener("beforeinput", handleBeforeInput);
  editor.addEventListener("input", (event) => {
    rememberSelection();
    handleEditorInput(event);
  });

  rtlButton.addEventListener("click", () => setDirection("rtl"));
  ltrButton.addEventListener("click", () => setDirection("ltr"));

  editor.addEventListener("paste", (event) => {
    event.preventDefault();
    const text = (event.clipboardData || window.clipboardData).getData("text/plain");
    if (!text) return;

    commitCurrentState();
    isProgrammaticInput = true;
    try {
      document.execCommand("insertText", false, text);
    } finally {
      isProgrammaticInput = false;
    }

    const pastedState = captureEditorState();
    pushHistoryState(pastedState);
    lastObservedState = pastedState;
    inputStartState = null;
    updateHistoryButtons();
  });

  saveHistory();
  setDirection("rtl");
  updateListButtonStates();

  // Local multi-document persistence — Pixel Writer 0.8 Beta.
  const DOCUMENT_DB_NAME = "pixel-office-writer";
  const DOCUMENT_DB_VERSION = 3;
  const DOCUMENT_STORE_NAME = "documents";
  const LEGACY_DOCUMENT_ID = "active-document";
  const AUTOSAVE_DELAY = 650;
  const RECENT_DOCUMENT_LIMIT = 10;
  const DOCUMENTS_CHANNEL_NAME = "pixel-office-writer-documents";

  let documentDatabase = null;
  let documentStorageReady = false;
  let isLoadingDocument = false;
  let saveTimer = null;
  let lastEditedAt = null;
  let activeDocumentId = null;
  let documentObserver = null;
  let documentHasPendingChanges = false;
  let saveQueue = Promise.resolve();
  let documentsChannel = null;

  try {
    if ("BroadcastChannel" in window) {
      documentsChannel = new BroadcastChannel(DOCUMENTS_CHANNEL_NAME);
      documentsChannel.addEventListener("message", event => {
        if (event.data && event.data.type === "documents-updated") {
          if (event.data.deletedDocumentId && event.data.deletedDocumentId === activeDocumentId) {
            handleRemoteDocumentDeletion(event.data.deletedDocumentId);
          }
          renderRecentDocuments();
        }
      });
    }
  } catch (error) {
    console.warn("Pixel Writer: cross-tab notifications are unavailable.", error);
  }

  function setDocumentSaveStatus(state, message) {
    documentSaveStatus.dataset.state = state;
    const messageElement = documentSaveStatus.querySelector("span");
    if (messageElement) messageElement.textContent = message;
  }

  function updateLastEdited(timestamp) {
    if (!timestamp) {
      documentLastEdited.textContent = "هنوز ویرایشی انجام نشده";
      return;
    }

    try {
      const formatted = new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(timestamp));
      documentLastEdited.textContent = "آخرین ویرایش: " + formatted;
    } catch {
      documentLastEdited.textContent = "آخرین ویرایش: " +
        new Date(timestamp).toLocaleString();
    }
  }

  function normalizedDocumentTitle() {
    return (documentTitleInput.value || "").trim().slice(0, 120) || "بدون عنوان";
  }

  function refreshBrowserDocumentTitle() {
    document.title = normalizedDocumentTitle() + " — Pixel Writer";
  }

  function createDocumentId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return "doc-" + window.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return "doc-" + Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  }

  function openDocumentDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("مرورگر از IndexedDB پشتیبانی نمی‌کند."));
        return;
      }

      let request;
      try {
        request = window.indexedDB.open(DOCUMENT_DB_NAME, DOCUMENT_DB_VERSION);
      } catch (error) {
        reject(error);
        return;
      }

      request.onupgradeneeded = () => {
        const database = request.result;
        const store = database.objectStoreNames.contains(DOCUMENT_STORE_NAME)
          ? request.transaction.objectStore(DOCUMENT_STORE_NAME)
          : database.createObjectStore(DOCUMENT_STORE_NAME, { keyPath: "id" });

        if (!store.indexNames.contains("updatedAt")) {
          store.createIndex("updatedAt", "updatedAt", { unique: false });
        }

        if (!database.objectStoreNames.contains("documentVersions")) {
          const versions = database.createObjectStore("documentVersions", { keyPath: "id" });
          versions.createIndex("documentId", "documentId", { unique: false });
          versions.createIndex("createdAt", "createdAt", { unique: false });
          versions.createIndex("documentIdCreatedAt", ["documentId", "createdAt"], { unique: false });
        }
      };

      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => database.close();
        resolve(database);
      };
      request.onerror = () => reject(request.error || new Error("بازکردن پایگاه داده ناموفق بود."));
      request.onblocked = () => {
        setDocumentSaveStatus("warning", "ذخیره‌سازی در تب دیگری در حال استفاده است…");
      };
    });
  }

  function readRecentDocuments(database, limit = RECENT_DOCUMENT_LIMIT) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(DOCUMENT_STORE_NAME, "readonly");
      const store = transaction.objectStore(DOCUMENT_STORE_NAME);
      if (!store.indexNames.contains("updatedAt")) {
        reject(new Error("شاخص زمان ویرایش در پایگاه داده وجود ندارد."));
        return;
      }

      const request = store.index("updatedAt").openCursor(null, "prev");
      const records = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || records.length >= limit) return;
        const record = cursor.value;
        if (record && record.id && typeof record.html === "string") records.push(record);
        cursor.continue();
      };
      transaction.oncomplete = () => resolve(records);
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error("خواندن سندها لغو شد."));
    });
  }

  function readDocumentById(database, id) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(DOCUMENT_STORE_NAME, "readonly");
      const request = transaction.objectStore(DOCUMENT_STORE_NAME).get(id);
      let record = null;
      request.onsuccess = () => { record = request.result || null; };
      transaction.oncomplete = () => resolve(record);
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error("خواندن سند لغو شد."));
    });
  }

  function writeDocument(database, documentData) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(DOCUMENT_STORE_NAME, "readwrite");
      transaction.objectStore(DOCUMENT_STORE_NAME).put(documentData);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("ذخیره سند ناموفق بود."));
      transaction.onabort = () => reject(transaction.error || new Error("ذخیره سند لغو شد."));
    });
  }

  function removeDocument(database, id) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(DOCUMENT_STORE_NAME, "readwrite");
      transaction.objectStore(DOCUMENT_STORE_NAME).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error || new Error("انتقال سند قدیمی ناموفق بود."));
      transaction.onabort = () => reject(transaction.error || new Error("انتقال سند قدیمی لغو شد."));
    });
  }

  function sortDocumentsByDate(documents) {
    return documents
      .filter(record => record && record.id && typeof record.html === "string")
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }

  function formatDocumentDate(timestamp) {
    if (!timestamp || !Number.isFinite(Number(timestamp))) return "زمان ویرایش نامشخص";
    try {
      return new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(new Date(Number(timestamp)));
    } catch {
      return new Date(Number(timestamp)).toLocaleString();
    }
  }

  function announceDocumentsUpdated(deletedDocumentId = null) {
    if (!documentsChannel) return;
    try {
      documentsChannel.postMessage({
        type: "documents-updated",
        documentId: activeDocumentId,
        deletedDocumentId
      });
    } catch (error) {
      console.warn("Pixel Writer: could not notify other tabs.", error);
    }
  }

  function createDocumentRecord(title) {
    return {
      id: createDocumentId(),
      title: title || "سند جدید",
      html: "",
      direction: "rtl",
      textAlign: "right",
      updatedAt: Date.now()
    };
  }

  function setDocumentUrl(id) {
    const url = new URL(window.location.href);
    url.searchParams.delete("new");
    url.searchParams.set("id", id);
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }

  function clearDocumentUrl() {
    const url = new URL(window.location.href);
    url.searchParams.delete("new");
    url.searchParams.delete("id");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }

  function observeDocumentChanges() {
    if (!documentObserver) return;
    documentObserver.observe(editor, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true
    });
  }

  function createDocumentSnapshot() {
    return {
      id: activeDocumentId,
      title: normalizedDocumentTitle(),
      html: editor.innerHTML,
      direction: editor.getAttribute("dir") === "ltr" ? "ltr" : "rtl",
      textAlign: editor.style.textAlign || "",
      background: window.pixelWriterBackground ? window.pixelWriterBackground.getState() : null,
      updatedAt: Date.now()
    };
  }

  function scheduleDocumentSave() {
    if (!documentStorageReady || isLoadingDocument || !activeDocumentId) return;

    documentHasPendingChanges = true;
    lastEditedAt = Date.now();
    updateLastEdited(lastEditedAt);
    setDocumentSaveStatus("pending", "در انتظار ذخیره خودکار…");
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      saveCurrentDocument();
    }, AUTOSAVE_DELAY);
  }

  async function saveCurrentDocument() {
    if (!documentStorageReady || isLoadingDocument || !activeDocumentId) return false;
    if (!documentHasPendingChanges) {
      try {
        await saveQueue;
        return true;
      } catch {
        return false;
      }
    }

    const snapshot = createDocumentSnapshot();
    documentHasPendingChanges = false;
    if (snapshot.id === activeDocumentId) {
      setDocumentSaveStatus("saving", "در حال ذخیره محلی…");
    }

    const operation = saveQueue.catch(() => {}).then(() => writeDocument(documentDatabase, snapshot));
    saveQueue = operation;

    try {
      await operation;
      if (snapshot.id === activeDocumentId) {
        if (!documentHasPendingChanges) {
          lastEditedAt = snapshot.updatedAt;
          updateLastEdited(lastEditedAt);
          refreshBrowserDocumentTitle();
          setDocumentSaveStatus("saved", "ذخیره شد");
        } else {
          setDocumentSaveStatus("pending", "در انتظار ذخیره خودکار…");
        }
      }
      if (window.pixelWriterVersionHistory) {
        window.pixelWriterVersionHistory.onDocumentSaved(snapshot);
      }
      announceDocumentsUpdated();
      renderRecentDocuments();
      return true;
    } catch (error) {
      console.error("Pixel Writer: document autosave failed.", error);
      if (snapshot.id === activeDocumentId) {
        documentHasPendingChanges = true;
        setDocumentSaveStatus("error", "ذخیره محلی انجام نشد");
      }
      return false;
    }
  }

  async function flushCurrentDocument() {
    window.clearTimeout(saveTimer);
    saveTimer = null;
    return saveCurrentDocument();
  }

  function restoreDocumentSnapshot(snapshot) {
    isLoadingDocument = true;
    if (documentObserver) documentObserver.disconnect();

    savedRange = null;
    savedSelectionBookmark = null;
    pickerSelectionLocked = false;

    documentTitleInput.value = snapshot.title || "بدون عنوان";
    editor.innerHTML = typeof snapshot.html === "string" ? snapshot.html : "";
    const direction = snapshot.direction === "ltr" ? "ltr" : "rtl";
    editor.setAttribute("dir", direction);
    editor.style.textAlign = snapshot.textAlign ||
      (direction === "rtl" ? "right" : "left");
    if (window.pixelWriterPagination) window.pixelWriterPagination.reflow();
    if (window.pixelWriterBackground) window.pixelWriterBackground.setState(snapshot.background || null);

    const isRtl = direction === "rtl";
    rtlButton.classList.toggle("is-active", isRtl);
    ltrButton.classList.toggle("is-active", !isRtl);
    rtlButton.setAttribute("aria-pressed", String(isRtl));
    ltrButton.setAttribute("aria-pressed", String(!isRtl));
    directionStatus.textContent = isRtl
      ? "جهت نوشتار: راست‌به‌چپ"
      : "جهت نوشتار: چپ‌به‌راست";

    refreshBrowserDocumentTitle();
    lastEditedAt = Number(snapshot.updatedAt) || null;
    updateLastEdited(lastEditedAt);

    history = [];
    historyIndex = -1;
    inputStartState = null;
    lastObservedState = null;
    isDeleting = false;
    saveHistory();
    updateAlignmentState();
    updateListButtonStates();

    documentHasPendingChanges = false;
    isLoadingDocument = false;
    observeDocumentChanges();
  }

  function connectVersionHistory() {
    if (!documentDatabase || !documentStorageReady) return;
    if (!window.pixelWriterVersionHistory) {
      window.addEventListener("pixelwriterhistoryready", connectVersionHistory, { once: true });
      return;
    }

    window.pixelWriterVersionHistory.connect({
      database: documentDatabase,
      getDocumentId: () => activeDocumentId,
      getSnapshot: () => createDocumentSnapshot(),
      flush: () => flushCurrentDocument(),
      restore: async version => {
        if (!version || !activeDocumentId) return false;
        const restoredSnapshot = {
          id: activeDocumentId,
          title: version.title || normalizedDocumentTitle(),
          html: typeof version.html === "string" ? version.html : "",
          direction: version.direction === "ltr" ? "ltr" : "rtl",
          textAlign: typeof version.textAlign === "string" ? version.textAlign : "",
          background: version.background || null,
          updatedAt: Date.now()
        };
        restoreDocumentSnapshot(restoredSnapshot);
        documentHasPendingChanges = true;
        lastEditedAt = Date.now();
        updateLastEdited(lastEditedAt);
        setDocumentSaveStatus("pending", "در حال بازیابی نسخه…");
        return saveCurrentDocument();
      }
    });
    window.pixelWriterVersionHistory.activateDocument(activeDocumentId);
  }

  function activateVersionHistoryDocument() {
    if (documentStorageReady && window.pixelWriterVersionHistory) {
      window.pixelWriterVersionHistory.activateDocument(activeDocumentId);
    }
  }

  async function renderRecentDocuments() {
    if (!documentStorageReady || !documentDatabase || !recentDocumentsList) return;

    try {
      const documents = await readRecentDocuments(documentDatabase, RECENT_DOCUMENT_LIMIT);

      recentDocumentsList.replaceChildren();
      recentDocumentsEmpty.hidden = documents.length > 0;

      documents.forEach(record => {
        const row = document.createElement("div");
        row.className = "recent-document-row";

        const button = document.createElement("button");
        button.className = "recent-document-item";
        button.type = "button";
        button.dataset.documentId = record.id;
        button.setAttribute("aria-current", String(record.id === activeDocumentId));

        const icon = document.createElement("span");
        icon.className = "recent-document-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = "W";

        const copy = document.createElement("span");
        copy.className = "recent-document-copy";

        const title = document.createElement("strong");
        title.className = "recent-document-title";
        title.textContent = record.title || "بدون عنوان";

        const date = document.createElement("span");
        date.className = "recent-document-date";
        date.textContent = "آخرین ویرایش: " + formatDocumentDate(record.updatedAt);

        copy.append(title, date);
        button.append(icon, copy);

        const deleteButton = document.createElement("button");
        deleteButton.className = "recent-document-delete";
        deleteButton.type = "button";
        deleteButton.dataset.deleteDocumentId = record.id;
        deleteButton.dataset.documentTitle = record.title || "بدون عنوان";
        deleteButton.setAttribute("aria-label", "حذف سند " + (record.title || "بدون عنوان"));
        deleteButton.title = "حذف سند";
        deleteButton.textContent = "×";

        row.append(button, deleteButton);
        recentDocumentsList.append(row);
      });
    } catch (error) {
      console.error("Pixel Writer: recent documents could not be loaded.", error);
      recentDocumentsList.replaceChildren();
      recentDocumentsEmpty.hidden = false;
      recentDocumentsEmpty.textContent = "بارگذاری فهرست سندها ناموفق بود.";
    }
  }

  async function deleteDocumentById(id, title) {
    if (!documentStorageReady || !documentDatabase || !id) return;
    if (!window.confirm("سند «" + (title || "بدون عنوان") + "» از این مرورگر حذف شود؟")) return;

    try {
      const record = await readDocumentById(documentDatabase, id);
      if (!record) {
        await renderRecentDocuments();
        return;
      }

      const deletingActiveDocument = id === activeDocumentId;
      if (deletingActiveDocument) {
        const saved = await flushCurrentDocument();
        if (!saved) {
          setDocumentSaveStatus("error", "سند ذخیره نشد؛ حذف انجام نشد");
          return;
        }
      }

      await removeDocument(documentDatabase, id);
      if (window.pixelWriterVersionHistory) {
        await window.pixelWriterVersionHistory.deleteDocument(id);
      }

      if (deletingActiveDocument) {
        const remainingDocuments = await readRecentDocuments(documentDatabase, RECENT_DOCUMENT_LIMIT);
        if (remainingDocuments.length) {
          activeDocumentId = remainingDocuments[0].id;
          restoreDocumentSnapshot(remainingDocuments[0]);
          activateVersionHistoryDocument();
          setDocumentUrl(activeDocumentId);
          documentTitleInput.disabled = false;
          editor.setAttribute("contenteditable", "true");
          editor.removeAttribute("aria-disabled");
          setDocumentSaveStatus("saved", "سند حذف شد؛ سند دیگری باز شد");
        } else {
          const freshDocument = createDocumentRecord("سند جدید");
          await writeDocument(documentDatabase, freshDocument);
          activeDocumentId = freshDocument.id;
          restoreDocumentSnapshot(freshDocument);
          activateVersionHistoryDocument();
          setDocumentUrl(activeDocumentId);
          documentTitleInput.disabled = false;
          editor.setAttribute("contenteditable", "true");
          editor.removeAttribute("aria-disabled");
          setDocumentSaveStatus("saved", "سند حذف شد؛ سند تازه ساخته شد");
        }
      }

      await renderRecentDocuments();
      announceDocumentsUpdated(id);
    } catch (error) {
      console.error("Pixel Writer: deleting a document failed.", error);
      setDocumentSaveStatus("error", "حذف سند ناموفق بود");
    }
  }

  async function handleRemoteDocumentDeletion(id) {
    if (!documentStorageReady || !documentDatabase || !id || id !== activeDocumentId) return;

    window.clearTimeout(saveTimer);
    saveTimer = null;
    documentHasPendingChanges = false;

    try {
      await saveQueue.catch(() => {});
      await removeDocument(documentDatabase, id);
      if (window.pixelWriterVersionHistory) {
        await window.pixelWriterVersionHistory.deleteDocument(id);
      }
      const remainingDocuments = await readRecentDocuments(documentDatabase, RECENT_DOCUMENT_LIMIT);

      if (remainingDocuments.length) {
        activeDocumentId = remainingDocuments[0].id;
        restoreDocumentSnapshot(remainingDocuments[0]);
        activateVersionHistoryDocument();
        setDocumentUrl(activeDocumentId);
        documentTitleInput.disabled = false;
        editor.setAttribute("contenteditable", "true");
        editor.removeAttribute("aria-disabled");
        setDocumentSaveStatus("warning", "این سند در تب دیگری حذف شد؛ سند دیگری باز شد");
      } else {
        activeDocumentId = null;
        clearDocumentUrl();
        documentTitleInput.value = "";
        editor.replaceChildren();
        documentTitleInput.disabled = true;
        editor.setAttribute("contenteditable", "false");
        editor.setAttribute("aria-disabled", "true");
        documentLastEdited.textContent = "سندی برای ویرایش باقی نمانده";
        setDocumentSaveStatus("warning", "این سند در تب دیگری حذف شد؛ یک سند تازه بساز");
      }

      await renderRecentDocuments();
    } catch (error) {
      console.error("Pixel Writer: handling a remote document deletion failed.", error);
      setDocumentSaveStatus("error", "به‌روزرسانی فهرست پس از حذف ناموفق بود");
    }
  }

  async function openDocumentById(id) {
    if (!id || id === activeDocumentId) {
      recentDocumentsPopover.hidden = true;
      recentDocumentsButton.setAttribute("aria-expanded", "false");
      return;
    }

    const saved = await flushCurrentDocument();
    if (!saved) {
      setDocumentSaveStatus("error", "ابتدا ذخیره سند فعلی ناموفق بود");
      return;
    }

    try {
      const snapshot = await readDocumentById(documentDatabase, id);
      if (!snapshot) {
        setDocumentSaveStatus("warning", "این سند پیدا نشد؛ فهرست را تازه‌سازی کن");
        await renderRecentDocuments();
        return;
      }

      activeDocumentId = snapshot.id;
      restoreDocumentSnapshot(snapshot);
      activateVersionHistoryDocument();
      setDocumentUrl(activeDocumentId);
      setDocumentSaveStatus("saved", "سند بارگذاری شد");
      recentDocumentsPopover.hidden = true;
      recentDocumentsButton.setAttribute("aria-expanded", "false");
      await renderRecentDocuments();
    } catch (error) {
      console.error("Pixel Writer: opening a document failed.", error);
      setDocumentSaveStatus("error", "بازکردن سند ناموفق بود");
    }
  }

  async function createNewDocument() {
    if (!documentStorageReady || !documentDatabase) return;

    const saved = activeDocumentId ? await flushCurrentDocument() : true;
    if (!saved) {
      setDocumentSaveStatus("error", "سند فعلی ذخیره نشد؛ سند جدید ساخته نشد");
      return;
    }

    const snapshot = createDocumentRecord("سند جدید");
    try {
      await writeDocument(documentDatabase, snapshot);
      activeDocumentId = snapshot.id;
      restoreDocumentSnapshot(snapshot);
      activateVersionHistoryDocument();
      setDocumentUrl(activeDocumentId);
      documentTitleInput.disabled = false;
      editor.setAttribute("contenteditable", "true");
      editor.removeAttribute("aria-disabled");
      setDocumentSaveStatus("saved", "سند جدید ساخته شد");
      recentDocumentsPopover.hidden = true;
      recentDocumentsButton.setAttribute("aria-expanded", "false");
      await renderRecentDocuments();
      announceDocumentsUpdated();
      editor.focus();
    } catch (error) {
      console.error("Pixel Writer: creating a document failed.", error);
      setDocumentSaveStatus("error", "ساخت سند جدید ناموفق بود");
    }
  }

  async function migrateLegacyDocument(database) {
    const legacy = await readDocumentById(database, LEGACY_DOCUMENT_ID);
    if (!legacy) return null;

    const migratedId = createDocumentId();
    await writeDocument(database, { ...legacy, id: migratedId });
    await removeDocument(database, LEGACY_DOCUMENT_ID);
    return migratedId;
  }

  async function initializeDocumentStorage() {
    setDocumentSaveStatus("loading", "در حال آماده‌سازی سندهای محلی…");

    try {
      documentDatabase = await openDocumentDatabase();
      const migratedId = await migrateLegacyDocument(documentDatabase);
      const documents = await readRecentDocuments(documentDatabase, RECENT_DOCUMENT_LIMIT);
      const params = new URLSearchParams(window.location.search);
      const createRequested = params.get("new") === "1";
      let requestedId = params.get("id");
      if (requestedId === LEGACY_DOCUMENT_ID && migratedId) requestedId = migratedId;

      let initialDocument = null;
      let warningMessage = "";

      if (createRequested) {
        initialDocument = createDocumentRecord("سند جدید");
        await writeDocument(documentDatabase, initialDocument);
      } else if (requestedId) {
        initialDocument = await readDocumentById(documentDatabase, requestedId);
        if (!initialDocument) warningMessage = "سند درخواستی پیدا نشد؛ آخرین سند باز شد";
      }

      if (!initialDocument && documents.length) {
        initialDocument = documents[0];
      }

      if (!initialDocument) {
        initialDocument = createDocumentRecord("سند جدید");
        await writeDocument(documentDatabase, initialDocument);
      }

      activeDocumentId = initialDocument.id;
      restoreDocumentSnapshot(initialDocument);
      setDocumentUrl(activeDocumentId);

      documentTitleInput.disabled = false;
      editor.setAttribute("contenteditable", "true");
      editor.removeAttribute("aria-disabled");
      if (pageBreakButton) pageBreakButton.disabled = false;
      documentStorageReady = true;
      connectVersionHistory();

      documentObserver = new MutationObserver(() => {
        scheduleDocumentSave();
      });
      observeDocumentChanges();

      if (warningMessage) setDocumentSaveStatus("warning", warningMessage);
      else setDocumentSaveStatus("saved", createRequested ? "سند جدید ساخته شد" : "سند بارگذاری شد");

      await renderRecentDocuments();
      if (createRequested || migratedId || !documents.length) announceDocumentsUpdated();
    } catch (error) {
      console.error("Pixel Writer: IndexedDB initialization failed.", error);
      documentStorageReady = false;
      documentTitleInput.disabled = false;
      editor.setAttribute("contenteditable", "true");
      editor.removeAttribute("aria-disabled");
      if (pageBreakButton) pageBreakButton.disabled = false;
      newDocumentButton.disabled = true;
      recentDocumentsButton.disabled = true;
      setDocumentSaveStatus("error", "ذخیره‌سازی محلی در دسترس نیست");
      documentLastEdited.textContent = "ذخیره خودکار فعال نشد";
    }
  }

  if (pageBreakButton) {
    pageBreakButton.addEventListener("mousedown", event => event.preventDefault());
    pageBreakButton.addEventListener("click", () => {
      if (window.pixelWriterPagination) window.pixelWriterPagination.insertPageBreak();
    });
  }

  newDocumentButton.addEventListener("click", createNewDocument);

  recentDocumentsButton.addEventListener("click", async () => {
    const opening = recentDocumentsPopover.hidden;
    recentDocumentsPopover.hidden = !opening;
    recentDocumentsButton.setAttribute("aria-expanded", String(opening));
    if (opening) await renderRecentDocuments();
  });

  recentDocumentsList.addEventListener("click", event => {
    const deleteButton = event.target.closest("[data-delete-document-id]");
    if (deleteButton) {
      event.preventDefault();
      event.stopPropagation();
      deleteDocumentById(deleteButton.dataset.deleteDocumentId, deleteButton.dataset.documentTitle);
      return;
    }

    const button = event.target.closest("[data-document-id]");
    if (button) openDocumentById(button.dataset.documentId);
  });

  document.addEventListener("pointerdown", event => {
    if (!event.target.closest(".recent-documents-wrap")) {
      recentDocumentsPopover.hidden = true;
      recentDocumentsButton.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      recentDocumentsPopover.hidden = true;
      recentDocumentsButton.setAttribute("aria-expanded", "false");
    }
  });

  documentTitleInput.addEventListener("input", () => {
    refreshBrowserDocumentTitle();
    scheduleDocumentSave();
  });

  documentTitleInput.addEventListener("blur", () => {
    if (!documentTitleInput.value.trim()) {
      documentTitleInput.value = "بدون عنوان";
      refreshBrowserDocumentTitle();
      scheduleDocumentSave();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && documentStorageReady) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
      saveCurrentDocument();
    }
  });

  window.addEventListener("pagehide", () => {
    if (!documentStorageReady) return;
    window.clearTimeout(saveTimer);
    saveTimer = null;
    saveCurrentDocument();
  });

  window.addEventListener("pixelwriterbackgroundchange", scheduleDocumentSave);

  initializeDocumentStorage();
})();
