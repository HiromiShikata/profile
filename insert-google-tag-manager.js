const fs = require("node:fs");

const HEAD_BLOCK_PATTERN =
  /[ \t]*<!-- Google Tag Manager -->\r?\n[\s\S]*?<!-- End Google Tag Manager -->(?:\r?\n)?/g;
const BODY_BLOCK_PATTERN =
  /[ \t]*<!-- Google Tag Manager \(noscript\) -->\r?\n[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->(?:\r?\n)?/g;

const buildHeadBlock = (containerId) =>
  `  <!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({"gtm.start":
new Date().getTime(),event:"gtm.js"});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!="dataLayer"?"&l="+l:"";j.async=true;j.src=
"https://www.googletagmanager.com/gtm.js?id="+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,"script","dataLayer","${containerId}");</script>
<!-- End Google Tag Manager -->
`;

const buildBodyBlock = (containerId) =>
  `  <!-- Google Tag Manager (noscript) -->
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${containerId}"
height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<!-- End Google Tag Manager (noscript) -->
`;

const insertGoogleTagManager = (html, containerId) =>
  html
    .replace(HEAD_BLOCK_PATTERN, "")
    .replace(BODY_BLOCK_PATTERN, "")
    .replace(
      /<head>(\r?\n)/,
      (_, lineBreak) => `<head>${lineBreak}${buildHeadBlock(containerId)}`,
    )
    .replace(
      /<body>(\r?\n)/,
      (_, lineBreak) => `<body>${lineBreak}${buildBodyBlock(containerId)}`,
    );

const insertGoogleTagManagerIntoFiles = (htmlFilePaths, containerId) => {
  htmlFilePaths.forEach((htmlFilePath) => {
    const html = fs.readFileSync(htmlFilePath, "utf8");
    fs.writeFileSync(htmlFilePath, insertGoogleTagManager(html, containerId));
  });
};

if (require.main === module) {
  const [containerId, ...htmlFilePaths] = process.argv.slice(2);
  if (!containerId || htmlFilePaths.length === 0) {
    console.error(
      "Usage: node insert-google-tag-manager.js <container id> <html file>...",
    );
    process.exit(2);
  }
  insertGoogleTagManagerIntoFiles(htmlFilePaths, containerId);
}

module.exports = { insertGoogleTagManager, insertGoogleTagManagerIntoFiles };
