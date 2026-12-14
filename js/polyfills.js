(function (global) {
  "use strict";

  if (typeof Object.assign !== "function") {
    Object.assign = function (target) {
      if (target == null) throw new TypeError("Cannot convert undefined or null to object");
      var to = Object(target);
      for (var i = 1; i < arguments.length; i++) {
        var src = arguments[i];
        if (src != null) {
          for (var key in src) {
            if (Object.prototype.hasOwnProperty.call(src, key)) to[key] = src[key];
          }
        }
      }
      return to;
    };
  }

  if (!Array.prototype.includes) {
    Array.prototype.includes = function (search, start) {
      var o = Object(this), len = o.length >>> 0;
      if (len === 0) return false;
      var n = start | 0, k = Math.max(n >= 0 ? n : len - Math.abs(n), 0);
      while (k < len) {
        if (o[k] === search || (search !== search && o[k] !== o[k])) return true;
        k++;
      }
      return false;
    };
  }

  if (!Array.prototype.find) {
    Array.prototype.find = function (pred, thisArg) {
      var o = Object(this), len = o.length >>> 0;
      for (var i = 0; i < len; i++) {
        if (pred.call(thisArg, o[i], i, o)) return o[i];
      }
      return undefined;
    };
  }

  if (!Array.prototype.findIndex) {
    Array.prototype.findIndex = function (pred, thisArg) {
      var o = Object(this), len = o.length >>> 0;
      for (var i = 0; i < len; i++) {
        if (pred.call(thisArg, o[i], i, o)) return i;
      }
      return -1;
    };
  }

  if (global.NodeList && !global.NodeList.prototype.forEach) {
    global.NodeList.prototype.forEach = Array.prototype.forEach;
  }

  if (global.Element) {
    if (!Element.prototype.matches) {
      Element.prototype.matches = Element.prototype.msMatchesSelector || Element.prototype.webkitMatchesSelector;
    }
    if (!Element.prototype.closest) {
      Element.prototype.closest = function (selector) {
        var el = this;
        while (el && el.nodeType === 1) {
          if (el.matches(selector)) return el;
          el = el.parentElement || el.parentNode;
        }
        return null;
      };
    }
    if (!Element.prototype.remove) {
      Element.prototype.remove = function () {
        if (this.parentNode) this.parentNode.removeChild(this);
      };
    }
  }

  if (global.Promise && !global.Promise.prototype.finally) {
    global.Promise.prototype.finally = function (cb) {
      var P = this.constructor;
      return this.then(
        function (val) { return P.resolve(cb()).then(function () { return val; }); },
        function (err) { return P.resolve(cb()).then(function () { throw err; }); }
      );
    };
  }

  global.safeScrollBy = function (el, dx, dy) {
    if (!el) return;
    var isLow = !!(global.document && global.document.body && global.document.body.classList && global.document.body.classList.contains("low-power-mode"));
    try {
      if (typeof el.scrollBy === "function") {
        el.scrollBy({ left: dx || 0, top: dy || 0, behavior: isLow ? "auto" : "smooth" });
        return;
      }
    } catch (_) {}
    if (dx) el.scrollLeft += dx;
    if (dy) el.scrollTop += dy;
  };
})(window);
