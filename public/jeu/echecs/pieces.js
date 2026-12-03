'use strict';
/* LES PIECES — DOUZE SPRITES, DANS CE FICHIER.
 *
 * ELLES VENAIENT D'UNE PLANCHE DONNEE PAR ANTOINE (16 octobre 2026) et remplacent les
 * glyphes Unicode (♚♛♜). Trois raisons, dont deux qu'on ne voit qu'une fois le jeu sur
 * un ecran : un glyphe depend de la POLICE de l'appareil — le meme roi n'a pas le meme
 * dessin sur l'iPad et dans le navigateur d'essai, et sur Linux il sort filaire ; les
 * pleins (♚) sont les seuls lisibles en petit, donc les BLANCS devaient etre dessines
 * avec le glyphe des noirs et recolories, ce qui donne des pions blancs a l'ame grise ;
 * et un glyphe est une lettre — il s'aligne sur une ligne de base typographique, pas sur
 * le bas de sa case.
 *
 * CE QU'IL A FALLU FAIRE A LA PLANCHE, et c'est tout le travail :
 *   — RETIRER LE CONTOUR BLANC. Chaque piece y etait entouree d'un liseré blanc facon
 *     autocollant. Il ne s'enleve pas « par couleur » : les pieces blanches sont creme
 *     et portent des reflets blancs PURS a l'interieur de leur couronne. On remplit donc
 *     depuis le BORD de l'image, a travers le fond violet ET le blanc qui lui touche :
 *     le liseré est atteint, les reflets interieurs ne le sont pas — le trait noir qui
 *     cerne chaque piece arrete le remplissage ;
 *   — REVENIR A LA RESOLUTION NATIVE. L'art etait agrandi x4 (chaque pixel dessine
 *     occupait 4x4). Garde tel quel il pesait vingt fois plus et se serait reflou a
 *     l'affichage ; ramene a x1 il fait 17x28 pour un pion, et c'est le navigateur qui
 *     l'agrandit en `image-rendering:pixelated` — net a n'importe quelle taille.
 *
 * LES DOUZE TIENNENT EN 7 ko, en data-URL : la route `/jeu/` ne sert que `.js`, `.css`
 * et `.html` (pas d'image), et douze requetes pour 5 ko de dessin coutent plus cher que
 * de les porter ici. Rien a telecharger, rien a ajouter au serveur.
 *
 * `l` et `h` sont la TAILLE DE L'ART, en pixels dessines. C'est la page qui les met a
 * l'echelle, toutes du meme facteur : les pieces gardent entre elles le rapport de
 * hauteur d'un vrai jeu (le roi est le plus haut, le pion le plus petit), et chacune
 * pose sur le BAS de sa case.
 */

var EC_PIECES = {
  bP: { l: 17, h: 28, png: 'iVBORw0KGgoAAAANSUhEUgAAABEAAAAcBAMAAAB13UkXAAAAMFBMVEUAAAABAAHt5ry6tnr+++4joUvt5cESfDK9uIAknksAAAAAAAAAAAAAAAAAAAAAAACMM5amAAAAEHRSTlMA////////////AAAAAAAAMEvH4AAAAKxJREFUeNpNzDtOw0AYhdHzj10E0XhAokIidskikMU6qNgBy2E3WUgSoEM0HkHjykPh8OiOrnS/QFYLLTmrikTcD4EkOsZMYlyOu5FGxP7utbxL6tvDLr/QsPk4W8osfnsNecjdPEtimKbPnhAdTJI6paFOJNQvVrk+Kbb601aUVRek7n+lkfP57bwxp3iyHEUvLrfAIfIKtU03BfKh9bPGGmFqrx73MDz/Pb4BIFYyjlAvleMAAAAASUVORK5CYII=' },
  bR: { l: 21, h: 36, png: 'iVBORw0KGgoAAAANSUhEUgAAABUAAAAkBAMAAACUH2ytAAAAMFBMVEUAAAABAAHt5ry6tnr++u4joUvt5sASfDG4toMAAAAAAAAAAAAAAAAAAAAAAAAAAAAe1DAhAAAAEHRSTlMA//////////8AAAAAAAAAon2N0AAAAM1JREFUeNqNjzFuwkAQRd8fbxWJeDdIlMhxl5bUkdxT5Aa5S45Bx1HgBBYHQAkdDVpLNC4iNsXGyEgpmOpr/p/3NUKl6HxSxOBZ3gdVYCBfvBIAI48DjHRoGnj7AiGfnYiDOlo13z5GBAGA1OHAKoA9N3uBFsClzdzUQTl0WQ2j3jt0M9IbgAKmyJ/71P+X/7mXP/6xQC9aPvST2REHCi2BCxhP8RxCGRce6XOd82WraTVg9gpXZHL2vvmjnxy7wTlpqILoZh/fWdar8e0vjuovolK68eUAAAAASUVORK5CYII=' },
  bN: { l: 23, h: 41, png: 'iVBORw0KGgoAAAANSUhEUgAAABcAAAApBAMAAAAsdK9OAAAAMFBMVEXt5rsBAAEAAAC6tnr+++3t5cEioUoUezIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD7Ql29AAAAEHRSTlP//wD//////wAAAAAAAAAAts9asAAAAVpJREFUeNpVkL1OFFEYhp/vnLMxGDNzzg4So0FgOmPBmlNSQGNnMQZuwYvyKuACtpCKgmyBF2AgJBIl5HwOrGB2nUOx6yR275P3p3ilBkgEoDMAuJgAFtAdx9RD8XYcdQlJLeNtsAFSXDuBS544yPoM4C/YkNOb4x8P0PBg8t0tbELzBaR6bbqvRUKybFDZ4BvAi/VUwICB4K03BTBjpxT1mBYbI2gpe1DFECrey+C59fbFVVj58+FW76fDbCSQ60Omq7KHAdrThvnOKthAfvX9Zadn05/ZQDo9AC1FMWRFQbQEQwKPL0U9bAEwwIv1pm0AZh+1HGGfmiuAm/vZGqYgAlwPRyB1qll8d1E4/LcFEDpDu5Hu4nbarRWp09JACocfLju/OkM7mZyFMFmvFZfXb5gzb454l1xbAmMAow4b6SdCL8lUvd73jj51jmxpb5Xu96d/FD7/N/AIQkh0ajHrje4AAAAASUVORK5CYII=' },
  bB: { l: 21, h: 47, png: 'iVBORw0KGgoAAAANSUhEUgAAABUAAAAvBAMAAAD+2JxuAAAAMFBMVEUAAAABAAG6tnrt5rz+++3t5sEjoUsSfDG5toEAAAAAAAAAAAAAAAAAAAAAAAAAAAAPWtgEAAAAEHRSTlMA//////////8AAAAAAAAAon2N0AAAAOlJREFUeNptkUFKxEAQRV9NGom7qiCCG0nGnVfwMJ7Ly8XgAax2NY3glIvuxCDp1ePzmvpFASAGwAng7qwb/zjba04HMFiU5siTTatvjyq65h9Iy0VDRmu5wtIcO8MoWvNZYrlZ516V78aZhVzZI+ORawfpC15AAFFwIIGYAg4JzBSIjEAtXxmZiPd11n53dMccsimmR47IuPMXAKnVtj6TqEdkEuB8cuBgQDh0MDw839JfSvXbKRJiOmUnMh3Dyxf0pb+Uk9gMnBAjGVwdQDQR/u+EAJFkWnFO/N1ZahsAT/evuaK97f/+ApwcRmrQYCZqAAAAAElFTkSuQmCC' },
  bQ: { l: 25, h: 59, png: 'iVBORw0KGgoAAAANSUhEUgAAABkAAAA7BAMAAAB8ozxtAAAAMFBMVEUAAAAAAAG6tnnt5rz+++/t5sEjoUtjTDNELhkRfTNCMBZeTjQRgDTAt4AAAAAAAACaWUjCAAAAEHRSTlMA/////////////////wAAfnaZvAAAAUBJREFUeNq1kj1OA0EMhT/PjiJ+hGIvDRXKHgBBTZMjcAUKxBVoOQVH4CD0XIFEqagykzSJQIkpZlYEgYQosDSSn579PM8zAoYvNBmeicjtG483D9eDyysiHK9ohuh+BgGj2dBs8EwAEVBEgABwhG6UisYo6qOek2W7oEchB1hOC0pTtgE8F245ZuujXCu3s9pPAE+hRT31mqfnogA0wPp9vXcyee25zYgJAAIYUCY0wMHTrD301bpw0gE+ASKAKMx7D9BZ6FXqLBJEsA7Ds3smAolUWCJ4n/8+wZNYKQ/sxn8hsXL+2mc6AtOfNkGrXU7MK/L0fRNevZfGeUFiF5ITXn5W24Ut4C+ZiGjVsEzEDESHUzzlIAooGTACsrPoaPVSgGjcfYbquYZH6T7BS2SnEOndAaR4cv9c88HZ3VeVD3WLbrBuZ+LFAAAAAElFTkSuQmCC' },
  bK: { l: 25, h: 63, png: 'iVBORw0KGgoAAAANSUhEUgAAABkAAAA/BAMAAADnMn57AAAAMFBMVEWnoIxeTjOQeVwjnk1BMh0AAAABAAHt5ry6tnr+++7s5sEjoktiTDESejKMfZpDLhcIGZvLAAAAEHRSTlP//////wD/////////////1xohPgAAAYxJREFUeNq1krFuFDEURc/zWAIEmrVHkSjXu22aZH8A+Ih0CFEhpaOmQuIH6Gj5BXoi/oBFoglFZhaqSJDYikAZ7RKbwp6dLWgocOWrd5/vu/dZjgAsKQAbBSCP378DoNoH7OmLze0eogK48/TuMQAK4PrtrzcjCq9ZBQA5AsSABzYaoHkQvqQAaEDiB5Chz+7JoViTkbgfkMKs1DyQR1MAa1iPejXUI9oeBexRJqDah/639D/F99mDPAQeDczLb2JVu1VYOdyKMqeJLWBCRmo6D609G/qk8zYOjkihupkMfbAIdVeQmK4DrAcNzaSaEleHJwENWDzY08yM7daDBi8LIC5HBZgMU6evai7d373/DyRTSLN/72vCAVyZkkT0J+TFa2AWlKs/3/PlT1i8r2OupZxEKkzlAM7KK/OLRaiJy5znBR8BMQGNuCJdL9E0HhahBTHflbgDqoCDfoYifQKo4BboBrjJispoxI4e9M5OQKvJ9i7nmh3iub6MIwr6/vMnL0sM7pU823lk/Qf9on3+jXBZFQAAAABJRU5ErkJggg==' },
  nP: { l: 17, h: 28, png: 'iVBORw0KGgoAAAANSUhEUgAAABEAAAAcBAMAAAB13UkXAAAAMFBMVEUAAAAAAABiTDJDMBiDak5ELhkkoUsSezZdTDE/MBw8LxwknU1CLyBjUDAAAAAAAABZQFljAAAAEHRSTlMA/////////////////wAAfnaZvAAAALRJREFUeNpVzLFJBFEYhdHzv53A8D0GNFJmpwOxANkOtAMDC9gtxdDQDmxAWKzABlYxNngTGAyCOwazKGYfF+4JFNNAopSyyTRE6h6QRMaGEEtMbxJrrAnay5eyGyT27+UM8estKH3J4yiJvtbPFTF7qmSqTT9VEr4rc+kOFY+Wh+3GFRa0R/l5Gv8p+aS9KNssxepr/+r6TrQdsIsyh6lpTgc4f2rMaxIzQm2Obz+g3P89fgBqFi2pcYOSBQAAAABJRU5ErkJggg==' },
  nR: { l: 21, h: 36, png: 'iVBORw0KGgoAAAANSUhEUgAAABUAAAAkBAMAAACUH2ytAAAAMFBMVEUAAAAAAABiTDJDMBiEak1ELhgloUsUejVeTTM9MRlJLyBBMCBhUDYAAAAAAAAAAABsAYK9AAAAEHRSTlMA////////////////AAAAwO6tUQAAANhJREFUeNqNj7FKxFAQRc+dPNxtJO+RxcJtEksbWa1sxML/8Bf8ne38Az9FOzsN2iwL4cVCCUF8FtnIKoJOdbmcOcMI5aL1SRGDSld+rnPI0Onb3eE6f11hUPdADxjpGSB7BCEPABGDi1CchNk1CAIAqcWBO6th5/57L9Ax2PstGJBibEqGjB1Qj3kzf+XyR59BgXxcp+5X3v7p3/7RQdVa+UAecaDAS+ADMorU7U8nqz510qId+KMbN6vqQfjkFb6Uybnd0d44FgPDpNF4CqLbu9x4wnJ79xMOATqy35mshgAAAABJRU5ErkJggg==' },
  nN: { l: 23, h: 41, png: 'iVBORw0KGgoAAAANSUhEUgAAABcAAAApBAMAAAAsdK9OAAAAMFBMVEU/MiEknklCLyBdUDBiTDIBAAAAAABDMBhELhiDak1eTDEloUtjUDITezc9MR4/LxbklkMhAAAAEHRSTlP///////8A////////////LGZlgAAAAX1JREFUeNpFjD1rFFEYhZ/7zl3BhcyHATvZmEaERBZTWiSQ+QHbCGkCsxZbyoogiBbZX5DCP2BlM8UsBKwsLG02bJE2a2yF+N6dhUFnklwLN+upzgPPOWYAoCRALQD4VAH+QZCnuoJwL0/dEtQtyHfBApo2YzgJ2xa8ywGuQPDaNQmQdRCvi5guMAZZPNw7CqbQd12CrR+/HlUHUy7efrgSrrXiI/3qOEPWoIZe8a4qkDIL0hNwx80c4SycZNwxw8hjw/OEkjoa+fU/YhL8VgsXmTkClF+h76IMAb9Nj8IMCwR0owUajRyCH37qgbgIBD2qx4yjvosR/waafDAsRnOCjc8A2/PTyePL4MmzGTC9qJr7NxK6FMCtd8Ga882dxMUuPnzVtsQzAJgktVB2VNNd1acOM1CWMW1LfA8SlJej2lJ+p9XjCy+itvgH0NDAdQdbdoAcQJxlsbM8SLA3M1axcnlbg7vW7Ltb7ZtdO11Zsf39/ueyb742z//vm7+QOY8RojXfYwAAAABJRU5ErkJggg==' },
  nB: { l: 21, h: 47, png: 'iVBORw0KGgoAAAANSUhEUgAAABUAAAAvBAMAAAD+2JxuAAAAMFBMVEUAAAABAABiTDJDMBiDak1ELhgloUteTTMUejVBMSA/LhxJLyAAAAAAAAAAAAAAAAAhdOV9AAAAEHRSTlMA//////////////8AAAAAHuuroAAAASRJREFUeNptkbFKA0EQhr+ZLCQYJLsnURCjyWElNgGxjb6Br+AL+By+ja+QTrDQ0i5eZ3XcIYJrJHsWu5dEcKqf4ZuZf2YAEAdAByDbX3lAATrnrCMxCpDlttUy+Lxta4fd46fGx/wKTGLkSvXnOjLyLXY2r6EDez2xj9r42DOEdf8bilZ358Bl1O9i2fOxlqXrh2cPAoiFChCQbAyLKvafFd4ffnkEovmmjvwFRw/tLqNys1cx3miiCd1cAAWymg/7Tx5V3eINyY8FSH5s/8zvNB4DOCpH+ZcxQE4ekv9hWPZel/E+wTk3jXPlZFZVL9UEhOEuOaGQslYZxcnNBJMBC4DTN6OTdMxF+0KAxuigfWxpdBoZeqVENwCVObhL+fx+u/YXjwxSD9gVX8oAAAAASUVORK5CYII=' },
  nQ: { l: 25, h: 59, png: 'iVBORw0KGgoAAAANSUhEUgAAABkAAAA7BAMAAAB8ozxtAAAAMFBMVEUAAAAAAABiTDJDMBiDak1ELhgloUu6t3js57peTTISfDX//v49MRpBMCAAAAAAAACUkPlOAAAAEHRSTlMA/////////////////wAAfnaZvAAAAaNJREFUeNq1kT1vE0EQhp9ZrzA+EL4zKSBSjOMqtlIkgEiQQHJK/geiQ3JHBzVdOlr+AZQUFKmRUCI6hHS5FAErH9q1AmbPSLsUexdBOgq2mkcz874zswIZYZqajGDRyLOSV+OX42b5Ag1mTjDYS3MQyEhmJDOCRYHS0ENrQIHy97Czro/E82LEqNsBGtDaHe4MPoT5zKGgJTs01UFVeQiUHm9j38Y18OlapfL5Mk2hiCrM9eaPleNDF3OKT2oPqsqTtTHjVVtVyurb9N3PCSBABkCwMbfw4GzoFo2LdJYMv7V8AWiA8BHatSaoPq+JKpICgAENnTZ9fCHB0oDkfulcOVjMXbwStaEActeD3601l4wxUM3JUbJsv7pzv/r9L5JbELb+ra8BXEdScxTcxUs0QB5Nrwxd68Yk0tVk0Py1YiYXL68B3UV59SU6yEMzbZvvy5EW9vA55eMUBLkN9ArovkHTMaCmBmxqlfSBHj1QWyiW6iGfFugOQA6wfWdfc1D/AzmS/bFQ0Kp9DnKq1XpRQT8/lXo7AKNvbr+vYj168rfKb0tZjWNN6y0KAAAAAElFTkSuQmCC' },
  nK: { l: 25, h: 63, png: 'iVBORw0KGgoAAAANSUhEUgAAABkAAAA/BAMAAADnMn57AAAAMFBMVEUkoEvr5rteTTESejU/MBmLfpi4t3v69eOMgJlAMCAAAAAAAABiTDJDMBiEak1ELhhDaKhuAAAAEHRSTlP/////////////AP//////KeUZWAAAAZhJREFUeNq1kjFv1EAQhb9ZL6RAxOvcSQghdI5/AOhwDxw/AyiOiv+UKg3N0YCQ0nAS8AOQIyQ6cBwi6MK6ID4FfF4K7/qCREPBVvP0Zt+8NxpZACS4GmgUgDxePgFAA5i9+cLVgAL4NecRBHRpn2cAyAKQA/PzHtBoAB6CHVTGV9NjV3skrbVIUEm2ZCpPTY/k/jm4vZnnCgB3GOatYb2Z/icangKmESBe0x1EVJebI89dMcCN0Pl9W3J1a8j37QHX3gbXpl0Cpu6589koT66Hf6uT2zbfCom4WfA+3nhRGanfi5jelqXRsBOT0VXiajSovLSQrHqVdjlk0GDlDqi2CJoTa0/TMMG9U1n05u/Z/weSCax3//3fuAZ+mD6RtJZTEL+z2aFKS2Lbd0ajJM5HPrtbwidwvlOlqoPP/kIm1ibW+gsZ1/OuhA8GNHK3eqnSrmK7QLNTgIpLENMoyYCUFNQuivXcm1yDHqf7UAKQfdTdceK51Rd0V15IpFU81HKmmVJ5lJ7Ic7Np/MqrPNRR/kJeXxA5+w3Wg3wFHprfyQAAAABJRU5ErkJggg==' },};

/* LA PLUS HAUTE (le roi) DONNE L'ECHELLE : tout est rapporte a elle, sinon deux pieces
 * cote a cote n'ont plus le meme pied. C'est la hauteur D'ART BRUTE, socle compris. */
var EC_PIECE_HAUT = 63;

/* LE SOCLE : LES DEUX DERNIERES RANGEES DE PIXELS DE CHAQUE SPRITE N'APPARTIENNENT PAS
 * A LA PIECE. La planche d'origine posait chaque piece sur un petit tapis — une bande
 * VERT VIF (35,161,75) et son trait noir —, le meme sur les douze, exactement deux
 * rangees a chaque fois.
 *
 * ON NE LE VOYAIT PAS TANT QUE LE PLATEAU ETAIT EN NOIR ET BLANC : le `grayscale(1)`
 * applique aux sprites (17 octobre 2026) rendait ce tapis gris, et il passait pour
 * l'ombre portee de la piece. Le jour ou le damier est passe au VERT de chess.com
 * (3 decembre 2026) et ou les pieces ont repris leurs couleurs, douze bandes de gazon
 * sont apparues sous les pieces — sur un damier vert, l'effet est celui d'un defaut
 * d'affichage.
 *
 * ON NE RETOUCHE PAS LES DONNEES POUR AUTANT : les sprites restent ce qu'ils sont, et
 * c'est l'AFFICHAGE qui coupe les deux rangees (hauteur visible = `h - EC_PIECE_SOCLE`,
 * image posee par le haut). Reencoder douze PNG pour deux rangees de pixels, c'est
 * perdre la planche d'origine pour toujours contre un gain nul. */
var EC_PIECE_SOCLE = 2;

function ecSprite(p) {
  var s = EC_PIECES[(p < 'a' ? 'b' : 'n') + p.toUpperCase()];
  return s ? 'data:image/png;base64,' + s.png : '';
}

if (typeof module === 'object' && module.exports) {
  module.exports = {
    EC_PIECES: EC_PIECES, EC_PIECE_HAUT: EC_PIECE_HAUT,
    EC_PIECE_SOCLE: EC_PIECE_SOCLE, ecSprite: ecSprite,
  };
}
