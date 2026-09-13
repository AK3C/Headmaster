"""Les icones en SVG : la police de la machine n'a pas les glyphes emoji, et un
carre tofu dans une maquette se lit comme un bug de la maquette."""
I = {
 'GIT':   '<circle cx="7" cy="6" r="2.4"/><circle cx="7" cy="18" r="2.4"/><circle cx="17" cy="9" r="2.4"/><path d="M7 8.4v7.2M17 11.4c0 3-3 3.6-10 4.2"/>',
 'FILES': '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>',
 'SEARCH':'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
 'RUN':   '<path d="M7 4l13 8-13 8z" fill="currentColor" stroke="none"/>',
 'GEAR':  '<circle cx="12" cy="12" r="3.2"/><path d="M12 3.2v2.4M12 18.4V20.8M3.2 12h2.4M18.4 12h2.4M5.8 5.8l1.7 1.7M16.5 16.5l1.7 1.7M18.2 5.8l-1.7 1.7M7.5 16.5l-1.7 1.7"/>',
 'GRID':  '<rect x="4" y="4" width="7" height="7" rx="1.4"/><rect x="13" y="4" width="7" height="7" rx="1.4"/><rect x="4" y="13" width="7" height="7" rx="1.4"/><rect x="13" y="13" width="7" height="7" rx="1.4"/>',
 'BELL':  '<path d="M6 9a6 6 0 1112 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 004 0"/>',
 'SCR':   '<rect x="3" y="5" width="18" height="12" rx="1.6"/><path d="M9 20h6"/>',
 'GLOBE': '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c2.5 2.6 2.5 12.4 0 16M12 4c-2.5 2.6-2.5 12.4 0 16"/>',
 'PLUS':  '<path d="M12 5v14M5 12h14"/>',
 'TRASH': '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
 'CHEV':  '<path d="M6 15l6-6 6 6"/>',
 'CAM':   '<path d="M3 8.5h4l1.6-2.5h6.8L17 8.5h4v10H3z"/><circle cx="12" cy="13" r="3.4"/>',
 'CHIP':  '<rect x="7" y="7" width="10" height="10" rx="1.4"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/>',
 'PY':    '<path d="M12 3c3 0 4.5 1 4.5 3.5V10H9v1.5h9c2 0 3 1.6 3 4s-1 4.5-3 4.5h-2v-3.5C16 14 14.5 13 12 13H7c-2 0-3-1.6-3-4S5 5 7 5h5z"/>',
 'ARROW': '<path d="M12 19V5M5 12l7-7 7 7"/>',
 'BACK':  '<path d="M15 5l-7 7 7 7"/>',
}
def svg(name, cls='ic'):
    return '<svg class="%s" viewBox="0 0 24 24">%s</svg>' % (cls, I[name])
def inject(s):
    """`__NOM__` devient l'icone, `__NOM_S__` sa petite version."""
    for k in I:
        s = s.replace('__%s_S__' % k, svg(k, 'ic s')).replace('__%s_M__' % k, svg(k, 'ic m'))
        s = s.replace('__%s__' % k, svg(k))
    return s
