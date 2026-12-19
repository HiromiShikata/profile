#!/usr/bin/env bash
set -euo pipefail

# Generates every resume artifact from the inputs of the current checkout and
# verifies each PDF. Exits non-zero when any artifact is missing or invalid.
# publish-generated-files.sh runs this again on a fresh checkout of the latest
# main whenever a push is rejected, so generated files are never published
# from older inputs.

check_pdf_generation() {
  local pdf_file="$1"
  if [ ! -f "$pdf_file" ] || ! pdftk "$pdf_file" dump_data > /dev/null 2>&1; then
    ls -la generated
    echo "Error: PDF generation failed or produced invalid PDF: $pdf_file"
    return 1
  fi
  echo "Successfully generated and validated: $pdf_file"
}

export RESUME_PUPPETEER_NO_SANDBOX=true
export PUPPETEER_EXECUTABLE_PATH="/usr/bin/google-chrome"

mkdir -p generated

echo "Current directory contents before generation:"
ls -la generated/resume/

npm run generate:en
check_pdf_generation "generated/HiromiShikata-FullStack-Engineer-and-Manager.resume.full.en.pdf"
npm run generate:ja
check_pdf_generation "generated/HiromiShikata-FullStack-Engineer-and-Manager.resume.full.ja.pdf"
cp generated/resume.full.ja.yaml generated/resume.full.ja.masked.yaml
sed 's/志方 裕美 (シカタ ヒロミ)\|shikata@uminoseisaku.com\|+81-50-5354-8192/"**********"/g' -i generated/resume.full.ja.masked.yaml
sed 's@hiromishikata.github.io@**********@g' -i generated/resume.full.ja.masked.yaml
npm run generate:resume --file=resume.full.ja.masked
check_pdf_generation "generated/HiromiShikata-FullStack-Engineer-and-Manager.resume.full.ja.masked.pdf"
cp generated/resume.full.en.yaml generated/resume.full.en.masked.yaml
sed 's/Hiromi Shikata\|shikata@uminoseisaku.com\|+81-50-5354-8192/"**********"/g' -i generated/resume.full.en.masked.yaml
sed 's@hiromishikata.github.io@**********@g' -i generated/resume.full.en.masked.yaml
npm run generate:resume --file=resume.full.en.masked
check_pdf_generation "generated/HiromiShikata-FullStack-Engineer-and-Manager.resume.full.en.masked.pdf"
npm run generate:short:ja
check_pdf_generation "generated/resume/HiromiShikata.resume.short.ja.pdf"

curl -sL "https://uploads.toptal.io/profile_photo/image/user/2891861/default_60a7a04cf286e45ce38131d735eb4e98.jpg" -o .render-jpcv/photo.jpg
npx render-jpcv@1.0.5 build rirekisho.yaml
mv rirekisho.pdf generated/resume/HiromiShikata.rirekisho.pdf
check_pdf_generation "generated/resume/HiromiShikata.rirekisho.pdf"

echo "Current directory contents after generation:"
ls -la generated

node insert-google-tag-manager.js GTM-NH7SBSVG generated/*.html generated/resume/*.html
npm run format

echo "Git status:"
git status

./check-pdf-page-limit.sh generated/resume/HiromiShikata.resume.short.ja.pdf 5
