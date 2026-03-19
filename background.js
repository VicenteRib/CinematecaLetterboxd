const TMDB_BEARER = "Use your own TMDB Bearer token here";

async function fetchTmdbMovie(title, year) {
  const url = new URL("https://api.themoviedb.org/3/search/movie");
  url.searchParams.set("query", title);
  url.searchParams.set("include_adult", "true");
  url.searchParams.set("language", "en-US");
  url.searchParams.set("page", "1");
  if (year) url.searchParams.set("year", year);

  const response = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${TMDB_BEARER}`,
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw new Error(`TMDB error: ${response.status}`);
  }

  const data = await response.json();
  return data.results?.[0] || null;
}

function extractAverageRatingFromHtml(html) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  let rating = doc.querySelector(".average-rating")?.textContent?.trim();
  if (rating) return rating;

  const twitterData2 = doc.querySelector('meta[name="twitter:data2"]')?.content?.trim();
  if (twitterData2) return twitterData2;

  const match = html.match(/class="[^"]*average-rating[^"]*">\s*([0-9.]+)\s*</);
  if (match) return match[1];

  return null;
}

async function fetchLetterboxdRating(tmdbId) {
  const response = await fetch(`https://letterboxd.com/tmdb/${tmdbId}`, {
    redirect: "follow"
  });

  if (!response.ok) {
    throw new Error(`Letterboxd error: ${response.status}`);
  }

  const html = await response.text();
  const averageRating = extractAverageRatingFromHtml(html);

  return {
    averageRating,
    letterboxdUrl: response.url
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "GET_LETTERBOXD_RATING") return;

  (async () => {
    try {
      const { title, year } = message.payload || {};

      if (!title) {
        sendResponse({ error: "Missing title" });
        return;
      }

      const tmdbMovie = await fetchTmdbMovie(title, year);

      if (!tmdbMovie?.id) {
        sendResponse({ error: "Not Found, probably some short movies" });
        return;
      }

      const lb = await fetchLetterboxdRating(tmdbMovie.id);

      sendResponse({
        title: tmdbMovie.title,
        releaseDate: tmdbMovie.release_date,
        tmdbId: tmdbMovie.id,
        averageRating: lb.averageRating || "No rating in Letterboxd",
        letterboxdUrl: lb.letterboxdUrl
      });
    } catch (error) {
      console.error("Error in GET_LETTERBOXD_RATING:", error);
      sendResponse({ error: error.message || "Unknown error" });
    }
  })();

  return true;
});