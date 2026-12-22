#!/bin/sh
# 要判断24（呼び込みベル）・27（ノルマ後のあふれ）・10（ノルマ）の組み合わせを、まとめて計測して表にする（docs/balance/2026-12-23-combo-quota.md と同じ組み）
#   sh tools/combo.sh [出力フォルダ] [シード数] [並列数]
# 例: kawa が 24 を ×0.9 に決めたら、既定を変えたあとでこれを回す（「既定」の行が新しい既定になる。24 の列は同じ値なので差が出なくなる）
# 1本 32シード×12日で、4コアで全部（4腕前×7組）40〜50分
OUT=${1:-/tmp/combo}; SEEDS=${2:-32}; PAR=${3:-4}
mkdir -p "$OUT"
B24="--set queue.bellMul=0.9"; B27="--set queue.ovfMet=clear"
: > "$OUT/jobs.txt"
for pr in beginner casual normal expert; do
  echo "$OUT/base_$pr --profile $pr" >> "$OUT/jobs.txt"
  echo "$OUT/b24_$pr --profile $pr $B24" >> "$OUT/jobs.txt"
  echo "$OUT/b27_$pr --profile $pr $B27" >> "$OUT/jobs.txt"
  echo "$OUT/b2427_$pr --profile $pr $B24 $B27" >> "$OUT/jobs.txt"
  echo "$OUT/b2427c10_$pr --profile $pr $B24 $B27 --set quota.c=10" >> "$OUT/jobs.txt"
  echo "$OUT/b2427c14_$pr --profile $pr $B24 $B27 --set quota.c=14" >> "$OUT/jobs.txt"
  echo "$OUT/b2427d6_$pr --profile $pr $B24 $B27 --set quota.d=6" >> "$OUT/jobs.txt"
done
cat "$OUT/jobs.txt" | xargs -P "$PAR" -L 1 sh -c "node tools/bot.mjs --seeds $SEEDS --days 12 \"\$@\" > \$0.txt 2>&1"
for pr in beginner casual normal expert; do
  echo "## $pr"
  python3 tools/bottable.py "既定" "$OUT/base_$pr.txt" $pr "24 ベル×0.9" "$OUT/b24_$pr.txt" $pr "27 ノルマ後のあふれはクリア" "$OUT/b27_$pr.txt" $pr \
    "24+27" "$OUT/b2427_$pr.txt" $pr "24+27＋ノルマ c10" "$OUT/b2427c10_$pr.txt" $pr "24+27＋ノルマ c14" "$OUT/b2427c14_$pr.txt" $pr "24+27＋ノルマ d6" "$OUT/b2427d6_$pr.txt" $pr
  echo
done | tee "$OUT/table.md"
