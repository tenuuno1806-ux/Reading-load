// Step 1: when the toolbar icon is clicked, collect the links on the page
// and open the planner in a new tab.

// This function runs inside the course page, so it must be self-contained.
function collectLinks() {
  const selection = window.getSelection();
  const range = selection && !selection.isCollapsed ? selection.getRangeAt(0) : null;
  const likely = /\.pdf($|[?#])|\/files\/\d+|\/mod\/(resource|url|page)\/|pluginfile\.php|doi\.org|jstor\.org|arxiv\.org/i;
  const seen = new Set();
  const links = [];

  for (const a of document.querySelectorAll('a[href]')) {
    if (range && !range.intersectsNode(a)) continue;
    if (!range && a.closest('nav, header, footer, [role="navigation"]')) continue;
    if (!/^https?:$/.test(a.protocol)) continue;

    const url = a.href.split('#')[0];
    const title = a.textContent.replace(/\s+/g, ' ').trim();
    if (!title || url === location.href.split('#')[0] || seen.has(url)) continue;

    seen.add(url);
    // If the student highlighted a section, assume they want everything in it.
    links.push({ url, title: title.slice(0, 160), selected: Boolean(range) || likely.test(url) });
  }
  // The page itself may be the reading, for example a Google Doc or a PDF.
  if (!range && /^https?:$/.test(location.protocol)) {
    const isReading = location.hostname === 'docs.google.com' || document.contentType === 'application/pdf';
    const title = document.title.replace(/ - Google (Docs|Slides)$/, '') || 'This page';
    links.unshift({ url: location.href.split('#')[0], title, isPage: true, selected: isReading || !links.length });
  }
  return { page: document.title, links: links.slice(0, 200) };
}

async function openPlanner(tab) {
  let scan;
  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: collectLinks
    });
    scan = injection.result;
  } catch {
    scan = { page: '', links: [], error: "Chrome doesn't let extensions read this page. Try it on a course page." };
  }
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ [id]: scan });
  await chrome.tabs.create({ url: `planner.html?scan=${id}`, index: tab.index + 1 });
}

chrome.action.onClicked.addListener(openPlanner);
