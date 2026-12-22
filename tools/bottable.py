# ボットの出力（tools/bot.mjs のテキスト）を比べる表にする。python3 tools/bottable.py 見出し ファイル 腕前 [見出し ファイル 腕前 ...]
# 列: DAY1 の満杯秒・手待ち秒・こぼれ秒・匂い秒・来客、DAY6/9/12 をクリアした割合（やり直し込み）、到達日の中央
import re,sys
def load(f):
    prof=None; D={}; surv=None
    for l in open(f):
        m=re.match(r'^=== (\w+)',l)
        if m: prof=m.group(1); D.setdefault(prof,{}); continue
        m=re.match(r'^ +(\d+) +\d+ \|',l)
        if m and prof:
            F=l.split('|'); d=int(m.group(1)); a=F[1].split(); c=F[3].split(); e=F[5].split(); h=F[6].split() if len(F)>6 else ['-','-','-']
            D[prof][d]=dict(clr=a[1],full=c[2],arr=e[0],q=e[1],ovf=e[3],spill=h[0],aroma=h[1],idle=h[2])
        m=re.match(r'^(beginner|casual|normal|good|expert) +(\d+%.*)\| +(\d+)',l)
        if m: surv=(m.group(1), m.group(2).split(), m.group(3)); D.setdefault('_surv',{})[m.group(1)]=surv
    return D
def row(label, f, p):
    D=load(f); d=D.get(p,{}); s=D.get('_surv',{}).get(p)
    g=lambda k,x: d.get(k,{}).get(x,'-')
    sv=s[1] if s else ['-']*12
    ovf=s[1][-1] if False else None
    return f"| {label} | {g(1,'full')} | {g(1,'idle')} | {g(1,'spill')} | {g(1,'aroma')} | {g(1,'arr')} | {sv[5] if len(sv)>5 else '-'} | {sv[8] if len(sv)>8 else '-'} | {sv[11] if len(sv)>11 else '-'} | {s[2] if s else '-'} |"
hdr="| | DAY1 満杯秒 | DAY1 手待ち秒 | DAY1 こぼれ秒 | DAY1 匂い秒 | DAY1 来客 | DAY6 まで | DAY9 まで | DAY12 まで | 到達日の中央 |\n|---|---|---|---|---|---|---|---|---|---|"
args=sys.argv[1:]
print(hdr)
for i in range(0,len(args),3): print(row(args[i],args[i+1],args[i+2]))
