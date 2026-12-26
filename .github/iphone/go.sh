set -e
mkdir -p out
# newest iOS here that knows the wanted phone
L=$(xcrun simctl list devices available -j | WANT="$WANT" python3 -c "
import json,sys,os,re
d=json.load(sys.stdin)['devices']; w=os.environ['WANT']; o=[]
for k,l in d.items():
    m=re.search(r'iOS-([0-9-]+)$',k)
    if not m: continue
    for x in l:
        if x['name'].startswith('iPhone') and 'Duo' not in x['name']: o.append((x['name']==w,[int(v) for v in m[1].split('-')],x['udid'],x['name']))
o.sort(key=lambda x:(x[1],x[0])); b=o[-1]; print(b[2],'.'.join(map(str,b[1])),b[3])")
UD="${L%% *} ${L#* * }"; export IOS=$(echo "$L" | cut -d' ' -f2)
export UDID=${UD%% *} DEV="${UD#* }"
echo "RESULT device $DEV iOS $IOS"
for n in 1 2 3; do   # a fresh machine is sometimes very slow to start its first phone
  xcrun simctl boot "$UDID" 2>/dev/null || true
  ( xcrun simctl bootstatus "$UDID" -b | tail -1 ) & W=$!
  for i in $(seq 1 60); do kill -0 $W 2>/dev/null || break; sleep 5; done
  if ! kill -0 $W 2>/dev/null; then echo "phone started, try $n"; break; fi
  kill $W 2>/dev/null || true; xcrun simctl shutdown "$UDID" || true; sleep 5
done
sleep 20
npx appium --log-level error --relaxed-security > appium.log 2>&1 &
for i in $(seq 1 90); do curl -sf http://127.0.0.1:4723/status >/dev/null && break; sleep 1; done; echo "driver up after $i s"
ok=0
for P in ${PLAY:-play.mjs}; do
  for n in 1 2; do
    echo "RESULT ==== $P"; if node $P; then ok=1; break; fi
    echo "RESULT $P failed, try $n"; tail -30 appium.log
  done
done
[ $ok = 1 ]
