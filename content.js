function extractMovieInfo() {
  const movie = document.querySelector("div.infoDetail:not(.hide)");
  if (movie) {
    const titleTag = movie.querySelector("div.infoTitleProg");
    const title = titleTag ? titleTag.textContent.trim() : null;

    const biblios = [...movie.querySelectorAll("div.infoBiblio")];
    const yearSource = biblios[2]?.textContent?.trim() || movie.textContent;
    const yearMatch = yearSource.match(/\b(19|20)\d{2}\b/);
    const year = yearMatch ? yearMatch[0] : null;

    if (title) {
      return { title, year };
    }
  }
  return null;
}


function initLbIcon() {
  try {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.getURL) {
      return;
    }
    
    const iconUrl = chrome.runtime.getURL('letterboxd-mac-icon.png');
    
    if (!document.getElementById('lb-icon-style')) {
      const style = document.createElement('style');
      style.id = 'lb-icon-style';
      style.textContent = `
        .lb-icon::before {
          content: '';
          display: inline-block;
          width: 40px;
          height: 40px;
          margin-right: 8px;
          background-image: url('${iconUrl}');
          background-size: contain;
          background-repeat: no-repeat;
          background-position: center;
          vertical-align: middle;
        }
      `;
      document.head.appendChild(style);
    }
  } catch (e) {
    console.warn('Failed to initialize icon:', e.message);
  }
}

initLbIcon();

function insertRatingBox(text, url = null) {
  let box = document.getElementById("lb-rating-box");

  if (!box) {
    box = document.createElement("div");
    box.id = "lb-rating-box";

    const anchorTarget =
      document.querySelector("div.infoDetail:not(.hide)") ||
      document.body.firstElementChild ||
      document.body;

    anchorTarget.prepend(box);

  box.innerHTML = '';

  if (url) {
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.id = "lb-rating-link";
    link.style.display = "inline-flex";
    link.style.alignItems = "center";
    link.style.gap = "0";

    const iconSpan = document.createElement("span");
    iconSpan.className = "lb-icon";
    iconSpan.style.display = "inline-block";

    const ratingSpan = document.createElement("span");
    ratingSpan.className = "lb-rating-value";
    ratingSpan.textContent = text;

    link.appendChild(iconSpan);
    link.appendChild(ratingSpan);
    box.appendChild(link);
  } else {
    const container = document.createElement("div");
    container.style.display = "inline-flex";
    container.style.alignItems = "center";
    container.style.gap = "0";

    const iconSpan = document.createElement("span");
    iconSpan.className = "lb-icon";
    iconSpan.style.display = "inline-block";

    const ratingSpan = document.createElement("span");
    ratingSpan.className = "lb-rating-value";
    ratingSpan.textContent = text;

    container.appendChild(iconSpan);
    container.appendChild(ratingSpan);
  box.appendChild(container);
  }
}
}

const ratingCache = new Map(); 

function makeCacheKey(title, year) {
  return `${title}::${year ?? ""}`.toLowerCase();
}

function getFromStorage(key) {
  return new Promise((resolve) => {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      try {
        chrome.storage.local.get([key], (res) => {
          resolve(res ? res[key] : null);
        });
      } catch (e) {
        resolve(null);
      }
    } else {
      resolve(null);
    }
  });
}

function setToStorage(key, value) {
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    try {
      chrome.storage.local.set({ [key]: value });
    } catch (e) {
      //ignore
    }
  }
}

function debounce(fn, wait) {
  let t = null;
  return function (...args) {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

function waitForInfo(timeout = 1200, interval = 100) {
  return new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      const info = extractMovieInfo();
      if (info) {
        resolve(info);
        return;
      }
      if (Date.now() - start > timeout) {
        resolve(null);
        return;
      }
      setTimeout(check, interval);
    };
    check();
  });
}

async function fetchAndRender(info) {
  if (!info || !info.title) return;
  const cacheKey = makeCacheKey(info.title, info.year);

  insertRatingBox("loading...");

  if (ratingCache.has(cacheKey)) {
    const cached = ratingCache.get(cacheKey);
    insertRatingBox(cached.averageRating ?? "not found", cached.letterboxdUrl);
    return;
  }

  const persistent = await getFromStorage(cacheKey);
  if (persistent) {
    ratingCache.set(cacheKey, persistent);
    insertRatingBox(persistent.averageRating ?? "not found", persistent.letterboxdUrl);
    return;
  }

  try {
    const result = await chrome.runtime.sendMessage({ type: "GET_LETTERBOXD_RATING", payload: info });
    
    const value = {
      averageRating: result?.averageRating ?? result?.error ?? "not found",
      letterboxdUrl: result?.letterboxdUrl || null,
    };

    ratingCache.set(cacheKey, value);
    setToStorage(cacheKey, value);

    insertRatingBox(value.averageRating, value.letterboxdUrl);

    try {
      if (value.letterboxdUrl) {
        const linkTag = document.createElement('link');
        linkTag.rel = 'prefetch';
        linkTag.href = value.letterboxdUrl;
        document.head.appendChild(linkTag);
        const preconnect = document.createElement('link');
        preconnect.rel = 'preconnect';
        preconnect.href = new URL(value.letterboxdUrl).origin;
        preconnect.crossOrigin = '';
        document.head.appendChild(preconnect);
      }
    } catch (e) {
    }
  } catch (err) {
    console.error(err);
    const value = {
      averageRating: "Error fetching rating",
      letterboxdUrl: null,
    };
    ratingCache.set(cacheKey, value);
    setToStorage(cacheKey, value);
    insertRatingBox(value.averageRating);
  }
}

async function main() {
  const info = await waitForInfo();

  if (!info) {
    const existing = document.getElementById("lb-rating-box");
    if (existing) existing.remove();
    return;
  }

  const cacheKey = makeCacheKey(info.title, info.year);
  if (ratingCache.has(cacheKey)) {
    const cached = ratingCache.get(cacheKey);
    insertRatingBox(cached.averageRating ?? "not found", cached.letterboxdUrl);
    return;
  }

  const persistent = await getFromStorage(cacheKey);
  if (persistent) {
    ratingCache.set(cacheKey, persistent);
    insertRatingBox(persistent.averageRating ?? "not found", persistent.letterboxdUrl);
    return;
  }

  insertRatingBox("loading...");

  try {
    const result = await chrome.runtime.sendMessage({
      type: "GET_LETTERBOXD_RATING",
      payload: info,
    });

    const value = {
      averageRating: result?.averageRating ?? result?.error ?? "not found",
      letterboxdUrl: result?.letterboxdUrl || null,
    };

    ratingCache.set(cacheKey, value);
    setToStorage(cacheKey, value);

    insertRatingBox(value.averageRating, value.letterboxdUrl);
  } catch (err) {
    console.error(err);
    const value = {
      averageRating: "Error fetching rating",
      letterboxdUrl: null,
    };
    ratingCache.set(cacheKey, value);
    setToStorage(cacheKey, value);
    insertRatingBox(value.averageRating);
  }
}

main();

const debouncedMain = debounce(main, 250);

document.removeEventListener && document.removeEventListener('click', null, true);

document.addEventListener('click', (e) => {
  const anchor = e.target.closest && e.target.closest('a[href*="id="]');
  if (anchor) {
    try {
      const href = anchor.getAttribute('href') || '';
      const params = new URLSearchParams(href.split('?')[1] || window.location.search);
      const id = params.get('id');
      
      const title = (anchor.textContent || '').trim();
      const yearMatch = (anchor.parentElement?.textContent || '').match(/\b(19|20)\d{2}\b/);
      const year = yearMatch ? yearMatch[0] : null;

      if (title) {
        fetchAndRender({ title, year });
      } else if (id) {
        debouncedMain();
      }
    } catch (e) {
      console.error('Error in click handler:', e);
      debouncedMain();
    }

    return;
  }

  debouncedMain();
}, true);

document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") debouncedMain();
});

window.addEventListener("popstate", debouncedMain);

let observeTarget = document.querySelector("div.infoDetail")?.parentElement || document.body;

const observer = new MutationObserver((mutations) => {
  debouncedMain();
});

observer.observe(observeTarget, { childList: true, subtree: true, characterData: true });

const parentWatcher = new MutationObserver(() => {
  const newTarget = document.querySelector("div.infoDetail")?.parentElement || document.body;
  if (newTarget !== observeTarget) {
    observer.disconnect();
    observeTarget = newTarget;
    observer.observe(observeTarget, { childList: true, subtree: true, characterData: true });
    debouncedMain();
  }
});
parentWatcher.observe(document.body, { childList: true, subtree: true });

window.__lb_rating_clearCache = () => {
  ratingCache.clear();
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    chrome.storage.local.clear();
  }
};