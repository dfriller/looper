# baut index.html aus src/
s = open('src/app.html').read()
for k, f in [('LOOPJS', 'loop'), ('CHORDSJS', 'chords'), ('FXJS', 'fx'), ('DRUMSJS', 'drums')]:
    s = s.replace('/*' + k + '*/', open('src/' + f + '.js').read())
open('index.html', 'w').write(s)
