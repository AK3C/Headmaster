# L'interface de l'app — gestes, atelier

Ce que `CLAUDE.md` renvoyait ici : les gestes du doigt sur la conversation, et l'arbre
de l'atelier. A lire avant de toucher a `public/index.html` ou `public/code.html`.

- **DEUX GESTES DU DOIGT SUR LA CONVERSATION**, pour une tablette ou un telephone, ou
  `tab` n'existe pas et ou le bandeau des agents est hors de portee du pouce
  (`brancheGestes`, pose sur `#feed` et `#empty`) : **glisser a plat** passe a l'agent
  suivant (vers la gauche, comme on tourne une page) ou au precedent, **pincer pour
  dezoomer** fait descendre le bandeau des espaces — le geste du multitache d'iPadOS
  pour une vue d'ensemble. Trois choses a ne pas defaire : le glisse emprunte
  `focusSide` MOINS son dernier cran (`glisseAgent`) — au clavier le « VIDE » est un
  cran qu'on vise, au doigt c'est un ecran blanc obtenu en voulant tourner une page ; il
  ne part pas d'un bloc qui deborde (`glisseDepart`), lequel defile lui aussi a
  l'horizontale ; et l'ecouteur qui retient le zoom natif de Safari n'est branche
  qu'**une fois les deux doigts poses** — un `touchmove` non passif laisse en permanence
  sur la conversation retarderait le defilement a un doigt, qui est ce qu'on y fait tout
  le temps.

- **L'arbre de l'atelier est une COPIE de celui de l'app.** C'est demande : il doit s'y
  ressembler au pixel. Une correction faite d'un seul cote fait echouer `test/code.js` —
  recopie le bloc `ARBRE-COPIE` d'`index.html` dans `code.html`, ne corrige pas le test.
