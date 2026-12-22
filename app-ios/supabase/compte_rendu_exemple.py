from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from reportlab.lib.colors import HexColor
for n,f in [('A9','Archivo900.ttf'),('A8','Archivo800.ttf'),('P4','Plex400.ttf'),('P6','Plex600.ttf'),('P7','Plex700.ttf')]:
    pdfmetrics.registerFont(TTFont(n,f))
INK=HexColor('#0A0A0A'); GREY=HexColor('#6B6B6B'); LIGHT=HexColor('#E8E6E1'); RED=HexColor('#C83E31'); GREEN=HexColor('#2F7D4F'); BG=HexColor('#F2F0EC')
W,H=A4; M=52
c=canvas.Canvas('compte-rendu-novembre-2026-exemple.pdf',pagesize=A4)
c.setTitle('MatSafe — Compte rendu de novembre 2026'); c.setAuthor('MatSafe')
def wrap(text,font,size,maxw):
    words=text.split(' '); lines=[]; cur=''
    for w in words:
        t=(cur+' '+w).strip()
        if pdfmetrics.stringWidth(t,font,size)<=maxw: cur=t
        else: lines.append(cur); cur=w
    if cur: lines.append(cur)
    return lines
def para(x,y,text,font='P4',size=10.5,color=INK,maxw=W-2*M,lead=1.42):
    c.setFont(font,size); c.setFillColor(color)
    for l in wrap(text,font,size,maxw):
        c.drawString(x,y,l); y-=size*lead
    return y
def label(y,t):
    c.setFont('P7',8.5); c.setFillColor(GREY); c.drawString(M,y,t.upper()); return y-16
# Logo centré, en grand
logo=ImageReader('/home/claude/matsafe-/app-ios/www/logo-matsafe.png'); iw,ih=logo.getSize(); lw=150; lh=lw*ih/iw
c.drawImage(logo,(W-lw)/2,H-40-lh,lw,lh,mask='auto')
y=H-40-lh-34
c.setFont('A9',23); c.setFillColor(INK); c.drawCentredString(W/2,y,'Compte rendu de novembre 2026'); y-=18
c.setFont('P4',10.5); c.setFillColor(GREY); c.drawCentredString(W/2,y,'Salle de démo MatSafe · Préparé pour Rémy'); y-=30
# 1. Chiffres
y=label(y,"L'hygiène du club")
cols=[('95 %','des cours suivis d’un nettoyage','de tatami validé'),('91','nettoyages de tatami','après les cours'),('58','entretiens de vestiaires,','sanitaires et matériel')]
cw=(W-2*M)/3
for i,(n,a,b) in enumerate(cols):
    x=M+i*cw
    c.setFont('A9',30); c.setFillColor(INK); c.drawString(x,y-24,n)
    c.setFont('P4',9.5); c.setFillColor(GREY); c.drawString(x,y-40,a); c.drawString(x,y-52,b)
y-=72
y=para(M,y,'Mieux qu’en octobre : 5 points de plus de cours suivis d’un nettoyage validé.','P6',10.5,GREEN)
y-=14
# 2. Réglé
y=label(y,'Ce que le club a réglé')
y=para(M,y,'3 points signalés par les adhérents ont été réglés par le club ce mois-ci.')
y-=12
# 3. Vos retours
y=label(y,'Vos retours')
y=para(M,y,'1 retour envoyé le 8 novembre (vestiaires) : pris en charge le 9, réglé le 12 novembre.')
y-=12
# 4. Mois qui vient
y=label(y,'Le mois qui vient')
for t in ['Du 24 au 26 décembre : club fermé','Samedi 27 décembre : open mat de Noël, tous niveaux']:
    c.setFillColor(INK); c.circle(M+3,y+3.4,1.6,fill=1,stroke=0); y=para(M+12,y,t)
y-=12
# 5. Conseil
y=label(y,'Le conseil du mois')
y=para(M,y,'Nettoyer et sécher ses gants','A8',11.5); y-=1
y=para(M,y,'Aérez et essuyez l’intérieur après chaque usage. Sortez-les du sac en rentrant et laissez-les sécher complètement. Un absorbeur d’humidité prolonge leur vie.',size=10,color=HexColor('#3A3A3A'))
y-=18
# 6. Le mot de MatSafe
mot=('Bravo à toute l’équipe de la Salle de démo : les tatamis ont été nettoyés après presque chaque cours, '
     'et c’est encore mieux qu’en octobre. On progresse ensemble. Les compétiteurs peuvent préparer leurs échéances '
     'sereinement, et ceux qui viennent pour le plaisir s’entraînent dans une salle propre. '
     'Vous êtes nombreux à utiliser la téléconsultation : c’est une très bonne chose, continuez. Au moindre doute sur votre peau, '
     'vous pouvez consulter un médecin en ligne sans attendre. C’est comme ça qu’on tire tout le potentiel de MatSafe.')
lines=wrap(mot,'P4',10.5,W-2*M-36); bh=24+16+len(lines)*15+22
c.setFillColor(BG); c.roundRect(M,y-bh,W-2*M,bh,14,fill=1,stroke=0)
c.setFont('A8',12.5); c.setFillColor(INK); c.drawString(M+18,y-26,'Le mot de MatSafe')
yy=y-48
c.setFont('P4',10.5)
for l in lines: c.drawString(M+18,yy,l); yy-=15
c.setFont('P6',10); c.setFillColor(GREY); c.drawString(M+18,yy-4,'À très vite sur le tatami.')
# Pied
c.setStrokeColor(LIGHT); c.setLineWidth(1); c.line(M,44,W-M,44)
c.setFont('P4',8.5); c.setFillColor(GREY)
c.drawString(M,30,'Club labellisé MatSafe depuis septembre 2026'); c.drawRightString(W-M,30,'matsafe.fr')
c.save()
print(y-bh)
