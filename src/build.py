import re
r=lambda f: open(f,encoding='utf-8').read()
strip=lambda s: re.sub(r"^if \(typeof module.*$","",s,flags=re.M)
head=r('head.html'); body=r('body.html')
js='\n'.join([r('data.js'),strip(r('core.js')),r('weights.js'),strip(r('nn.js')),strip(r('agent.js')),strip(r('crowd.js')),r('app.js')])
open('SafeRoute_AI.html','w',encoding='utf-8').write(head+'\n'+body+'\n<script>\n'+js+'\n</script>\n')
print(len(head+body+js)/1e6,'MB')
