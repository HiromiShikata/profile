#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 2 ]; then
  echo "Usage: check-pdf-page-limit.sh <pdf file> <maximum pages>"
  exit 2
fi

pdf_file="$1"
maximum_pages="$2"

actual_pages=$(pdftk "$pdf_file" dump_data | grep NumberOfPages | awk '{print $2}')
if [ -z "$actual_pages" ]; then
  echo "Error: could not read the page count of $pdf_file"
  exit 1
fi
if [ "$actual_pages" -gt "$maximum_pages" ]; then
  echo "$pdf_file must be at most $maximum_pages pages, got $actual_pages"
  exit 1
fi
echo "$pdf_file has $actual_pages pages (limit $maximum_pages)"
