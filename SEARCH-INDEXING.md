# CueMinta search indexing

The indexable pages are listed in the [public sitemap](https://dheeraj-6.github.io/cueminta/sitemap.xml). CueMinta Web Marker stays at the [homepage’s Web Marker section](https://dheeraj-6.github.io/cueminta/#web-marker). The custom 404 page is excluded from the sitemap.

## Page metadata and search intent

| Page | Title | Description | Reader intent |
| --- | --- | --- | --- |
| [Homepage](https://dheeraj-6.github.io/cueminta/) | CueMinta Studio — Free AI Clip Generator & Clipping Software | Free, open-source AI clipping software for Windows. Find livestream highlights, edit gaming clips and export Shorts, Reels and TikToks without watermarks. | CueMinta, Cue Minta, free AI clip generator, free clipping software |
| [features.html](https://dheeraj-6.github.io/cueminta/features.html) | Smart Scan, Gaming Clips & OBS Workflows \| CueMinta Studio | Find highlights from local audio with Smart Scan, crop gameplay and facecam for vertical video, and turn OBS or YouTube markers into editable clip drafts. | local AI highlight detection, free gaming clip editor, OBS clipping tool, livestream highlights, Shorts maker |
| [getting-started.html](https://dheeraj-6.github.io/cueminta/getting-started.html) | Download & Set Up CueMinta Studio for Windows | Check portable Windows ZIP availability, set up FFmpeg and FFprobe, and learn how to create, update and remove CueMinta Studio. | CueMinta download, CueMinta Windows, portable video editor, FFmpeg setup |
| [faq.html](https://dheeraj-6.github.io/cueminta/faq.html) | CueMinta Studio FAQ — AI Clipping, Privacy & Exports | Answers about free AI clipping, watermarks, OBS support, offline processing, GPU and 4K exports, portable updates and Windows security. | AI clip generator without watermark, offline clipping software, account-free clipping, GPU and 4K exports |
| [privacy.html](https://dheeraj-6.github.io/cueminta/privacy.html) | Privacy & Local Video Processing \| CueMinta Studio | See what CueMinta Studio processes locally, what Web Marker stores in your browser, and when YouTube, GitHub, OBS and Phone Remote connect. | local video processing, local AI, recording privacy |

## Google Search Console

1. Sign in to [Google Search Console](https://search.google.com/search-console/). Choose **Add property → URL prefix** and enter **https://dheeraj-6.github.io/cueminta/** including the trailing slash.
2. Choose **HTML file** and download Google’s verification file. Place the file unchanged beside **index.html** in the **dheeraj-6/cueminta** repository. GitHub Pages should serve it under **/cueminta/**. Alternatively, paste Google’s exact HTML verification tag into the homepage’s **head**. [Google ownership verification guide](https://support.google.com/webmasters/answer/9008080)
3. Once the file or tag is visible in a signed-out browser, click **Verify**. Keep it in place.
4. Open **Sitemaps**, enter **sitemap.xml** in the URL-prefix property and submit. In **URL Inspection**, test the homepage and important guides, and request indexing where appropriate. [Sitemap submission](https://support.google.com/webmasters/answer/7451001) · [URL Inspection](https://support.google.com/webmasters/answer/12482179)

## Bing Webmaster Tools

1. Sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters/). Import the verified Search Console site or add **https://dheeraj-6.github.io/cueminta/** manually.
2. For manual setup, choose **XML file authentication** or **Meta tag authentication**. Place Bing’s downloaded **BingSiteAuth.xml** beside **index.html**, or paste the exact tag into the homepage **head**. Verify the file or tag after Pages deploys, then click **Verify**. [Bing ownership verification guide](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)
3. Under **Sitemaps**, submit **https://dheeraj-6.github.io/cueminta/sitemap.xml** unless the import already added it. Use **URL Inspection** to check crawling and indexing for the homepage and guides. [Bing URL Inspection guide](https://www.bing.com/webmasters/help/url-inspection-55a30305)

The project’s **/cueminta/robots.txt** mirrors its crawl intent. Search engines check **/robots.txt** at the hostname root for directives. Submit the project sitemap through the two dashboards. Ownership verification requires the owner’s exact file or tag, and indexing and rankings depend on the search engines. [Google robots.txt scope](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec)

When release availability changes, update the homepage and documentation availability copy together. Refresh the SoftwareApplication softwareVersion if the source version changes. The download button checks GitHub for the actual published ZIP and checksum before adding a link.
