# ボットの出力から、日ごとの杯・行列平均・あふれ% と、全体のあふれ/挑戦を表にする
#   python3 tools/botdays.py 見出し ファイル 腕前 [...]   （日は 3・6・9・12）
import re, sys
def load(f, prof):
    D = {}; cur = None; ovf = '-'
    for l in open(f):
        m = re.match(r'^=== (\w+)', l)
        if m: cur = m.group(1); continue
        m = re.match(r'^ +(\d+) +\d+ \|', l)
        if m and cur == prof:
            F = l.split('|'); c = F[3].split(); e = F[5].split()
            D[int(m.group(1))] = dict(cups=c[0], qavg=e[1], ovf=e[3])
        m = re.match(r'^(\w+) +\d+%.*\| +\d+ +[\d.]+ +[\d.]+ +(\d+%)', l)
        if m and m.group(1) == prof: ovf = m.group(2)
    return D, ovf
args = sys.argv[1:]; days = [3, 6, 9, 12]
print('| | ' + ' | '.join(f'DAY{d} 杯／行列平均／あふれ' for d in days) + ' | あふれ/挑戦 |')
print('|---|' + '---|' * len(days) + '---|')
for i in range(0, len(args), 3):
    D, ovf = load(args[i + 1], args[i + 2])
    print(f'| {args[i]} | ' + ' | '.join((f"{D[d]['cups']}／{D[d]['qavg']}／{D[d]['ovf']}" if d in D else '-') for d in days) + f' | {ovf} |')
