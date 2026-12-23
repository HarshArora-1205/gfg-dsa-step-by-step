/*
 * DSA Paste Helper - content script.
 *
 * The VS Code practice extensions open a problem as
 *     https://<site>/<problem>#dsa-paste=<base64url of {"v":1,"code":"...","lang":"cpp"}>
 * This script takes that fragment, removes it from the address bar, waits for
 * the site's code editor and puts the code into it.
 *
 * What it does NOT do: it never clicks Run or Submit, never reads the page
 * beyond locating the editor, never stores anything and never makes a network
 * request. Without the fragment it exits on the first line.
 */
(function () {
  "use strict";

  var match = /^#dsa-paste(?:=|%3D)([A-Za-z0-9_-]+)$/i.exec(String(location.hash || ""));
  if (!match) return;

  // Take the fragment out of the URL before the site's router sees it.
  try {
    history.replaceState(history.state, "", location.pathname + location.search);
  } catch (e) {
    /* keep going: the paste still works */
  }

  var payload;
  try {
    var b64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    var binary = atob(b64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    payload = JSON.parse(new TextDecoder("utf-8").decode(bytes));
  } catch (e) {
    return;
  }
  if (!payload || payload.v !== 1 || typeof payload.code !== "string" || !payload.code) return;

  var code = payload.code.replace(/\r\n/g, "\n");
  var wantedLang = String(payload.lang || "").toLowerCase();

  var LANGUAGE_NAMES = { cpp: "C++", c: "C", java: "Java", python: "Python", javascript: "JavaScript", csharp: "C#" };
  var SITE_LANGUAGE_NAMES = { c_cpp: "C/C++", cpp: "C++", c: "C", java: "Java", python: "Python", python3: "Python", javascript: "JavaScript", typescript: "TypeScript", csharp: "C#", golang: "Go", rust: "Rust", kotlin: "Kotlin" };
  // What each editor calls our languages.
  var LANGUAGE_ALIASES = {
    cpp: ["cpp", "c_cpp", "c++", "text/x-c++src"],
    c: ["c", "c_cpp", "text/x-csrc"],
    java: ["java", "text/x-java"],
    python: ["python", "python3", "text/x-python"],
    javascript: ["javascript", "js", "text/javascript"],
    csharp: ["csharp", "c#", "text/x-csharp"]
  };

  function visible(el) {
    return !!el && el.getClientRects().length > 0;
  }

  /** Finds the site's editable code editor. Returns { kind, get, set, language } or null. */
  function findEditor() {
    // Monaco (LeetCode, takeUforward)
    var m = window.monaco;
    if (m && m.editor && typeof m.editor.getModels === "function") {
      var editors = typeof m.editor.getEditors === "function" ? m.editor.getEditors() : [];
      editors = editors.filter(function (ed) {
        try {
          return ed.getModel() && !ed.getOption(m.editor.EditorOption.readOnly) && visible(ed.getDomNode());
        } catch (e) {
          return false;
        }
      });
      if (editors.length) {
        var editor = editors.filter(function (ed) { return ed.hasTextFocus && ed.hasTextFocus(); })[0] || editors[0];
        return {
          kind: "monaco",
          get: function () { return editor.getModel().getValue(); },
          set: function (text) {
            var model = editor.getModel();
            editor.pushUndoStop();
            editor.executeEdits("dsa-paste-helper", [{ range: model.getFullModelRange(), text: text, forceMoveMarkers: true }]);
            editor.pushUndoStop();
          },
          language: function () {
            var model = editor.getModel();
            return typeof model.getLanguageId === "function" ? model.getLanguageId() : "";
          }
        };
      }
    }
    // Ace (GeeksforGeeks)
    var aceEl = Array.prototype.filter.call(document.querySelectorAll(".ace_editor"), visible)[0];
    if (aceEl && window.ace && typeof window.ace.edit === "function") {
      var ace = window.ace.edit(aceEl);
      if (!ace.getReadOnly()) {
        return {
          kind: "ace",
          get: function () { return ace.getValue(); },
          set: function (text) { ace.setValue(text, -1); },
          language: function () {
            try {
              return String(ace.session.getMode().$id || "").split("/").pop();
            } catch (e) {
              return "";
            }
          }
        };
      }
    }
    // CodeMirror 5
    var cm5El = Array.prototype.filter.call(document.querySelectorAll(".CodeMirror"), function (el) { return visible(el) && el.CodeMirror; })[0];
    if (cm5El && !cm5El.CodeMirror.getOption("readOnly")) {
      var cm5 = cm5El.CodeMirror;
      return {
        kind: "codemirror",
        get: function () { return cm5.getValue(); },
        set: function (text) { cm5.setValue(text); },
        language: function () {
          var mode = cm5.getOption("mode");
          return typeof mode === "string" ? mode : (mode && mode.name) || "";
        }
      };
    }
    // CodeMirror 6
    var cm6El = Array.prototype.filter.call(document.querySelectorAll(".cm-content"), visible)[0];
    if (cm6El) {
      var view = (cm6El.cmView && cm6El.cmView.view) || (cm6El.cmTile && cm6El.cmTile.view);
      if (view && view.state && typeof view.dispatch === "function") {
        return {
          kind: "codemirror6",
          get: function () { return view.state.doc.toString(); },
          set: function (text) { view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }); },
          language: function () { return ""; }
        };
      }
    }
    // Codeforces submit form
    var area = document.querySelector("textarea#sourceCodeTextarea, textarea[name='source']");
    if (area) {
      return {
        kind: "textarea",
        get: function () { return area.value; },
        set: function (text) {
          area.value = text;
          area.dispatchEvent(new Event("input", { bubbles: true }));
          area.dispatchEvent(new Event("change", { bubbles: true }));
        },
        language: function () { return ""; }
      };
    }
    // A Monaco editor whose API the page does not expose: select all + paste
    // through the editor's own input element. The content can't be read back,
    // so this one is applied once (see step()).
    var monacoHost = Array.prototype.filter.call(document.querySelectorAll(".monaco-editor"), visible)[0];
    if (monacoHost) {
      var input = monacoHost.querySelector(".native-edit-context") || monacoHost.querySelector("textarea.inputarea") || monacoHost.querySelector("textarea");
      if (input) {
        return {
          kind: "monaco-dom",
          get: null,
          set: function (text) {
            var mac = /Mac/.test(navigator.platform);
            input.focus();
            input.dispatchEvent(new KeyboardEvent("keydown", { key: "a", code: "KeyA", keyCode: 65, which: 65, ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true }));
            var data = new DataTransfer();
            data.setData("text/plain", text);
            input.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
          },
          language: function () { return ""; }
        };
      }
    }
    return null;
  }

  var toastEl = null;
  function toast(text, isWarning) {
    try {
      if (!document.body) return;
      if (!toastEl) {
        toastEl = document.createElement("div");
        toastEl.setAttribute("role", "status");
        toastEl.style.cssText =
          "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:340px;padding:9px 14px;border-radius:6px;" +
          "font:13px/1.4 system-ui,-apple-system,'Segoe UI',sans-serif;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.35);" +
          "pointer-events:none;transition:opacity .3s ease;opacity:0;";
        document.body.appendChild(toastEl);
      }
      toastEl.textContent = text;
      toastEl.style.background = isWarning ? "#9a6700" : "#1a7f37";
      toastEl.style.opacity = "1";
      clearTimeout(toast.timer);
      toast.timer = setTimeout(function () {
        if (toastEl) toastEl.style.opacity = "0";
      }, isWarning ? 7000 : 3500);
    } catch (e) {
      /* a toast must never break the page */
    }
  }

  function same(a, b) {
    return String(a).replace(/\r\n/g, "\n").replace(/\s+$/, "") === String(b).replace(/\s+$/, "");
  }

  var startedAt = Date.now();
  var deadlineMs = 40000;
  var stuckChecks = 0;
  var pasted = false;
  var warnedLanguage = "";

  function finish() {
    clearInterval(timer);
  }

  function step() {
    if (Date.now() - startedAt > deadlineMs) {
      finish();
      return;
    }
    var editor;
    try {
      editor = findEditor();
    } catch (e) {
      editor = null;
    }
    if (!editor) {
      stuckChecks = 0;
      return;
    }
    try {
      var siteLang = String(editor.language() || "").toLowerCase();
      var accepted = LANGUAGE_ALIASES[wantedLang] || [];
      if (siteLang && accepted.length && accepted.indexOf(siteLang) < 0) {
        // Don't overwrite the draft of another language; wait for the user to switch.
        if (warnedLanguage !== siteLang) {
          warnedLanguage = siteLang;
          deadlineMs = Math.max(deadlineMs, Date.now() - startedAt + 60000);
          toast("Editor is set to " + (SITE_LANGUAGE_NAMES[siteLang] || siteLang) + ", your code is " + (LANGUAGE_NAMES[wantedLang] || wantedLang) + ". Switch the language here and it will be pasted.", true);
        }
        stuckChecks = 0;
        return;
      }
      if (!editor.get) {
        // Blind editor: wait until it has been on the page for a few checks
        // (so a restored draft has landed), paste once and stop.
        stuckChecks += 1;
        if (stuckChecks >= 6) {
          editor.set(code);
          finish();
          toast("Code pasted from your editor");
        }
        return;
      }
      if (same(editor.get(), code)) {
        // Sites restore their saved draft a moment after the editor mounts, so
        // only stop once the code has stayed put for a few checks.
        stuckChecks += 1;
        if (stuckChecks >= 4) {
          finish();
          if (pasted) toast("Code pasted from your editor");
        }
        return;
      }
      stuckChecks = 0;
      editor.set(code);
      pasted = true;
    } catch (e) {
      stuckChecks = 0;
    }
  }

  var timer = setInterval(step, 500);
  step();
})();
