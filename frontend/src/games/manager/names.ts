import type { Random } from '../random'

/**
 * Where a career is played: the towns of a country and the club names usual there. The clubs are
 * made up: a real town with a club word chosen at random, never a word its real clubs carry (each
 * town lists those), so no club is a real one, while the usual words (FC, VfL, United, Real) appear
 * for other towns. The leagues have no real names either: only "top flight", "second tier"…
 */
export type Country = 'en' | 'de' | 'es' | 'it' | 'fr' | 'nl' | 'pt'
export const COUNTRIES: readonly Country[] = ['en', 'de', 'es', 'it', 'fr', 'nl', 'pt']

/** A country's flag, for the career's start. */
export const FLAGS: Record<Country, string> = { en: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', de: '🇩🇪', es: '🇪🇸', it: '🇮🇹', fr: '🇫🇷', nl: '🇳🇱', pt: '🇵🇹' }

/** The money's sign. */
export const CURRENCY: Record<Country, string> = { en: '£', de: '€', es: '€', it: '€', fr: '€', nl: '€', pt: '€' }

/**
 * "Town|word,word": the town and the club words its real clubs carry, which it never gets here.
 * Club words: before the town, or after it where they end in "+" ("CF+": "Musterstadt CF").
 */
type Land = { towns: string; words: string; surnames: string; years?: boolean }

const LANDS: Record<Country, Land> = {
  en: {
    towns: `Manchester|United,City; Leeds|United; Newcastle|United,Town; Sheffield|United,Wednesday; Birmingham|City; Bristol|City,Rovers;
      Leicester|City; Norwich|City; Stoke|City; Hull|City; Coventry|City; Bradford|City; Exeter|City; Lincoln|City; Ipswich|Town; Luton|Town;
      Huddersfield|Town; Northampton|Town; Swindon|Town; Shrewsbury|Town; Mansfield|Town; Grimsby|Town,Borough; Blackburn|Rovers;
      Doncaster|Rovers; Wigan|Athletic; Oldham|Athletic; Bolton|Wanderers; Wolverhampton|Wanderers; Wycombe|Wanderers; Derby|County;
      Stockport|County; Nottingham|County,Forest; Preston; Plymouth; Peterborough|United; Southend|United; Cambridge|United,City;
      Oxford|United,City; Carlisle|United; Rotherham|United; Scunthorpe|United; Colchester|United; Hartlepool|United; Torquay|United;
      Crawley|Town; Cheltenham|Town; Burton|Albion; Brighton|Albion; Harrogate|Town; Salford|City; Yeovil|Town; Kidderminster|Harriers;
      Halifax|Town; Boston|United; Chester|City; York|City; Telford|United; Aldershot|Town; Cardiff|City; Swansea|City; Newport|County;
      Hereford|United; Stevenage|Borough; Fleetwood|Town; Kettering|Town; Nuneaton|Borough; Worcester|City; Bath|City; Gloucester|City;
      Truro|City; Lowestoft|Town; Maidstone|United; Sutton|United; Dover|Athletic; Scarborough|Athletic; Hyde|United; Darlington;
      Gateshead; Durham|City; Bedford|Town; Hastings|United; Basingstoke|Town; Winchester|City; Penrith; Kendal|Town; Whitby|Town;
      Chelmsford|City; Ashford|United,Town; Weymouth; Barnstaple|Town; Grantham|Town; Buxton`,
    words: 'United+ City+ Town+ Rovers+ Athletic+ Albion+ Wanderers+ County+ Rangers+ Borough+ Harriers+ Swifts+ Villa+ Corinthians+ Dynamos+',
    surnames: `Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood
      Jackson Clarke Harris Lewis Turner Hill Cooper Ward Morris Moore Clark King Baker Harrison Morgan Allen James Scott Phillips Watson
      Davis Parker Price Bennett Young Griffiths Mitchell Kelly Cook Carter Richardson Bailey Collins Bell Shaw Murphy Miller Cox Richards
      Khan Marshall Anderson Simpson Ellis Adams Singh Wilkinson Foster Chapman Powell Webb Rogers Gray Mason Ali Hunt Hussain Campbell
      Matthews Owen Palmer Holmes Mills Barnes Knight Lloyd Butler Russell Barker Fisher Stevens Jenkins Murray Dixon Harvey Graham
      Pearson Ahmed Fletcher Walsh Gibson Howard Andrews Stewart Elliott Reynolds Saunders Payne Fox Ford Pearce Day Brooks West
      Lawrence Cole Atkinson Bradley Spencer Gill Dawson Ball Burton O'Brien Watts Rose Booth Perry Ryan Grant Wells Armstrong Francis
      Rees Hayes Hart Hudson Newman Barrett Webster Hunter Gregory Carr Lowe Page Marsh Riley Dunn Woods Stone Okoro Mensah Boateng
      Diallo Costa Silva Nowak Byrne Doyle Quinn Fraser Haddad Moreau Rossi Martínez Nielsen Larsen Jansen Peeters Kovač`,
  },
  de: {
    towns: `Dortmund|Borussia; Mönchengladbach|Borussia; München|FC,TSV,Wacker; Bochum|VfL,SG; Wolfsburg|VfL; Stuttgart|VfB,Kickers;
      Freiburg|SC,FC; Berlin|Union,BSC,Viktoria,Blau-Weiß,Borussia,Tasmania,Dynamo,Hertha; Bremen|SV,Werder; Hamburg|SV,FC,Viktoria;
      Frankfurt|Eintracht,FSV; Braunschweig|Eintracht; Köln|FC,Viktoria,Fortuna; Nürnberg|FC; Kaiserslautern|FC; Düsseldorf|Fortuna;
      Bielefeld|Arminia; Hannover|SV,Arminia; Dresden|Dynamo,SG; Rostock|FC,Hansa; Augsburg|FC; Mainz|FSV,TSV; Leverkusen|TSV,Bayer;
      Leipzig|VfB,SG,Lok,Chemie; Darmstadt|SV; Fürth|SpVgg; Karlsruhe|SC,FC,Phönix; Paderborn|SC; Kiel|Holstein; Regensburg|SSV,Jahn;
      Münster|Preußen; Aachen|Alemannia; Essen|Rot-Weiß,Schwarz-Weiß; Duisburg|MSV; Osnabrück|VfL; Wiesbaden|SV; Halle|FC;
      Mannheim|SV,VfR; Verl|SC; Ingolstadt|FC,MTV; Cottbus|FC; Jena|FC; Offenbach|Kickers; Wuppertal|SV; Oberhausen|Rot-Weiß,SC;
      Saarbrücken|FC; Ulm|SSV; Heidenheim|FC; Lübeck|VfB; Meppen|SV; Zwickau|FSV; Magdeburg|FC; Bayreuth|SpVgg; Koblenz|TuS;
      Würzburg|Kickers,FC; Chemnitz|FC; Erfurt|FC,Rot-Weiß; Siegen|Sportfreunde; Krefeld|FC,Bayer; Potsdam|SV; Oldenburg|VfB;
      Göttingen|SC; Kassel|SV; Trier|Eintracht; Fulda|Borussia; Reutlingen|SSV; Worms|Wormatia; Flensburg; Gütersloh|FC; Lüneburg|SV;
      Celle; Hildesheim; Bamberg|FC; Passau; Landshut|SpVgg; Gera|Wismut; Schwerin; Greifswald|FC; Bocholt|FC; Konstanz;
      Rosenheim|TSV; Neumünster|VfR; Wetzlar; Gießen|FC; Marburg; Detmold; Herford|SC; Hameln`,
    words: `FC SV VfL VfB TSV SC SpVgg FSV TuS SG VfR SSV MSV BSC Eintracht Borussia Fortuna Alemannia Viktoria Union Germania Preußen Kickers
      Rot-Weiß Blau-Weiß Schwarz-Weiß Concordia Sportfreunde Teutonia Olympia Phönix Wacker Arminia Dynamo`,
    years: true,
    surnames: `Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Koch Richter Klein Wolf Schröder Neumann Schwarz
      Braun Zimmermann Krüger Hartmann Lange Werner Krause Lehmann Köhler Maier Herrmann Walter König Mayer Huber Kaiser Fuchs Peters Lang
      Scholz Möller Weiß Jung Hahn Schubert Vogel Friedrich Keller Günther Frank Berger Winkler Roth Beck Lorenz Baumann Franke Albrecht
      Schuster Simon Ludwig Böhm Winter Kraus Martin Schumacher Krämer Vogt Stein Jäger Otto Sommer Groß Seidel Heinrich Brandt Haas
      Schreiber Graf Schulte Dietrich Ziegler Kuhn Kühn Pohl Engel Horn Busch Bergmann Thomas Voigt Sauer Arnold Wolff Pfeiffer Ernst
      Brinkmann Hesse Kessler Lindner Wendt Petersen Hansen Jansen Stark Reuter Eder Brenner Bauer Kunz Rieger Thiel Paul Ebert Kirchner
      Seifert Frey Blum Dreyer Gerber Hofmann Holz Janke Kampe Lutz Mertens Nagel Ostermann Rademacher Sander Tews Ullrich Vetter Wirth
      Zander Yilmaz Kaya Demir Öztürk Nowak Kowalski Wójcik Novák Horvat Petrović Jovanović Hodžić Costa Silva Santos Diallo Traoré
      Mensah Owusu Andersen Nielsen Lindqvist Virtanen Moreau Dubois Rossi Bianchi García Fernández Okafor Haddad`,
  },
  es: {
    towns: `Madrid|Real,Atlético,Rayo; Barcelona|FC+,Sporting; Sevilla|FC+,Real; Valencia|CF+,Unión; Bilbao|Athletic,Atlético; Villarreal|CF+;
      San Sebastián|Real; Vigo|Real,Club; Getafe|CF+; Palma|Real,Atlético; Pamplona|Atlético,Club; Girona|FC+; Cádiz|CF+; Granada|CF+;
      Málaga|CF+,Atlético; Elche|CF+; Almería|UD+; Valladolid|Real; Zaragoza|Real,Deportivo; Gijón|Real,Sporting; Oviedo|Real;
      Santander|Racing,Real; La Coruña|Deportivo,Real; Las Palmas|UD+; Santa Cruz|CD; Huesca|SD+; Eibar|SD+; Leganés|CD; Vitoria|Deportivo;
      Córdoba|CF+; Albacete; Burgos|CF+; Miranda|CD; Ponferrada|SD; Lugo|CD; Castellón|CD; Huelva|Recreativo,Real; Murcia|Real,UCAM;
      Cartagena|FC+; Badajoz|CD; Salamanca|UD,Unión; León|Cultural; Alcorcón|AD; Logroño|UD+; Ferrol|Racing; Jaén|Real; Elda;
      Alicante|Hércules; Tarragona|Gimnàstic,Nàstic; Lleida|UE; Reus|CF+; Mérida|AD,UD; Cáceres|CP; Talavera|CF+; Guadalajara|CD;
      Toledo|CD; Ciudad Real; Linares|Deportivo,CD; Écija|Balompié; Marbella|UD; Algeciras|CF+; Ceuta|AD; Melilla|UD+; Ourense|CD,UD;
      Pontevedra|CF+; Ávila|Real; Segovia|Gimnástica; Soria|CD,Numancia; Palencia|CF+; Zamora|CF+; Teruel|CD; Jerez|Xerez,Deportivo;
      Sabadell|CE,Club; Terrassa|FC+; Badalona|CF+,Club; Mataró|CE; Gandía|CF+; Benidorm|CF+; Lorca|FC+; Motril|CF+; Antequera|CF+`,
    words: 'CF+ CD UD+ SD+ FC+ Real Atlético Deportivo Racing Sporting Unión Club Balompié+ Gimnástica Arenas',
    surnames: `García Martínez López Sánchez González Pérez Rodríguez Fernández Gómez Ruiz Díaz Hernández Moreno Muñoz Álvarez Romero Alonso
      Gutiérrez Navarro Torres Domínguez Vázquez Ramos Gil Ramírez Serrano Blanco Molina Morales Suárez Ortega Delgado Castro Ortiz Rubio
      Marín Sanz Núñez Iglesias Medina Garrido Cortés Castillo Santos Lozano Guerrero Cano Prieto Méndez Cruz Calvo Gallego Vidal León
      Márquez Herrera Peña Flores Cabrera Campos Vega Fuentes Carrasco Diez Caballero Reyes Nieto Aguilar Pascual Santana Herrero Lorenzo
      Montero Hidalgo Giménez Ibáñez Ferrer Durán Santiago Benítez Mora Vicente Vargas Arias Carmona Crespo Román Pastor Soto Sáez Velasco
      Moya Soler Parra Esteban Bravo Gallardo Rojas Etxeberria Aguirre Arrieta Goikoetxea Ugarte Larrañaga Puig Vila Costa Silva Diallo
      Traoré Koné Mensah Rossi Dubois Petrović Novak Okafor Benali`,
  },
  it: {
    towns: `Milano|AC,FC,Inter; Torino|FC,Juventus; Roma|AS,SS,Lazio; Napoli|SSC; Genova|Genoa,Sampdoria; Firenze|ACF; Bergamo|Atalanta;
      Bologna|FC; Verona|Hellas,AC; Udine|Udinese; Cagliari|Calcio+; Lecce|US; Salerno|US; Empoli|FC; Monza|AC; Sassuolo|US; Parma|Calcio+;
      Como|Calcio+; Venezia|FC; Cremona|US; Frosinone|Calcio+; Bari|SSC,AS; Palermo|FC,US; Brescia|Calcio+; Pisa|SC,AC; La Spezia|Calcio+;
      Ascoli|Calcio+; Modena|FC; Catania|Calcio+; Reggio Emilia|AC; Perugia|AC; Terni|Ternana; Cosenza|Calcio+; Catanzaro|US; Padova|Calcio+;
      Vicenza|LR; Livorno|US,AS; Ancona|US; Pescara|Delfino; Novara|Calcio+; Avellino|US; Trieste|US; Foggia|Calcio+; Taranto|FC; Siena|AC;
      Arezzo|SS; Lucca|AS; Pistoia|US; Piacenza|Calcio+; Alessandria|US; Cesena|AC,FC; Rimini|FC; Ferrara|SPAL; Carpi|FC; Latina|US;
      Trapani|FC; Messina|ACR; Reggio Calabria|Reggina; Crotone|FC; Benevento|Calcio+; Mantova|Calcio+; Varese|Calcio+; Treviso|FC;
      Prato|AC; Viterbo|Viterbese; Rieti|FC; Matera|FC; Potenza|SS; Sassari|Torres; Olbia|Calcio+; Pordenone|Calcio+; Lecco|Calcio+;
      Bolzano|FC; Trento|AC; Savona|FBC; Imola|Imolese; Gubbio|AS; Fano|Alma; Teramo|SS; Campobasso|FC; Caserta|Casertana; Siracusa|US`,
    words: 'AC FC US AS SS Calcio+ Sporting Atletico Virtus Unione Polisportiva Pro Libertas Audace Fortitudo',
    surnames: `Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti De Luca Mancini Costa Giordano Rizzo
      Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferrara Galli Martini Leone Longo Gentile Martinelli Vitale Lombardo
      Serra Coppola De Santis D'Angelo Marchetti Parisi Villa Ferraro Ferri Fabbri Bianco Marini Grasso Valentini Messina Sala De Angelis
      Gatti Pellegrini Palumbo Sanna Farina Rizzi Monti Cattaneo Morelli Amato Silvestri Mazza Testa Grassi Pellegrino Carbone Giuliani
      Benedetti Barone Rossetti Caputo Montanari Guerra Palmieri Bernardi Martino Fiore De Rosa Ferretti Bellini Basile Riva Donati Piras
      Vitali Battaglia Sartori Neri Costantini Milani Pagano Ruggiero Sorrentino D'Amico Orlando Negri Diallo Traoré Koné Mensah Silva
      Santos Petrović Novak Dubois García Okafor`,
  },
  fr: {
    towns: `Paris|FC,Racing,Stade; Marseille|Olympique; Lyon|Olympique; Lille|OSC; Monaco|AS; Nice|OGC; Rennes|Stade; Nantes|FC; Lens|RC;
      Strasbourg|RC,Racing; Montpellier|HSC; Toulouse|FC; Reims|Stade; Bordeaux|FC; Saint-Étienne|AS; Brest|Stade; Lorient|FC; Le Havre|AC;
      Metz|FC; Auxerre|AJ; Angers|SC,SCO; Nancy|AS; Caen|SM,Stade; Sochaux|FC; Guingamp|EA; Ajaccio|AC; Bastia|SC; Grenoble; Troyes;
      Amiens|SC; Clermont; Dijon|FCO; Valenciennes|FC; Laval|Stade; Niort; Rodez|AF; Annecy|FC; Dunkerque|USL; Rouen|FC,US; Pau|FC; Bourg;
      Châteauroux|LB; Orléans|US; Nîmes|Olympique; Sedan|CS; Le Mans|FC; Beauvais; Tours|FC; Martigues|FC; Avignon; Cannes|AS;
      Toulon|Sporting; Créteil|US; Boulogne|US; Saint-Ouen|Red Star; Gueugnon|FC; Istres|FC; Libourne; Vannes|OC; Cholet|SO; Concarneau|US;
      Quimper; Épinal|SAS; Colmar|SR; Mulhouse|FC; Besançon|Racing; Limoges; Poitiers|Stade; La Rochelle; Perpignan; Béziers|AS;
      Bayonne|Aviron; Biarritz; Arles; Fréjus; Chambéry; Valence; Calais|RUFC; Saint-Malo|US; Vendée; Brive; Agen; Évian`,
    words: 'FC AS SC Olympique Stade Racing AJ US SM RC Sporting Union Étoile Entente Avenir Jeunesse',
    surnames: `Martin Bernard Thomas Petit Robert Richard Durand Dubois Moreau Laurent Simon Michel Lefebvre Leroy Roux David Bertrand Morel
      Fournier Girard Bonnet Dupont Lambert Fontaine Rousseau Vincent Muller Lefèvre Faure André Mercier Blanc Guérin Boyer Garnier Chevalier
      François Legrand Gauthier Garcia Perrin Robin Clément Morin Nicolas Henry Roussel Mathieu Gautier Masson Marchand Duval Denis Dumont
      Lemaire Noël Meyer Dufour Meunier Brun Blanchard Giraud Joly Rivière Lucas Brunet Gaillard Barbier Arnaud Martinez Gérard Roche Renard
      Schmitt Roy Leroux Colin Vidal Caron Picard Roger Fabre Aubert Lemoine Renaud Dumas Lacroix Olivier Philippe Bourgeois Pierre Benoît
      Rey Leclerc Diallo Traoré Koné Camara Diarra Mendy Cissé Sissoko Touré Bamba Benali Haddad Mbaye Ndiaye Sow Fofana Costa Silva`,
  },
  nl: {
    towns: `Amsterdam|FC,AFC; Rotterdam|Sparta,Excelsior; Eindhoven|FC; Utrecht|FC; Arnhem|Vitesse; Alkmaar; Enschede|FC; Den Haag;
      Groningen|FC,Be Quick; Heerenveen|SC; Zwolle; Nijmegen; Sittard|Fortuna; Almelo; Tilburg; Waalwijk; Breda; Kerkrade; Venlo; Emmen|FC;
      Volendam|FC; Deventer; Doetinchem; Leeuwarden|SC; Dordrecht|FC; Den Bosch|FC; Helmond; Velsen; Oss; Maastricht; Almere; Haarlem;
      Leiden; Zaandam; Apeldoorn; Veendam; Hoofddorp; Katwijk|VV; Spakenburg|SV; Rijnsburg; Amersfoort; Hilversum; Gouda; Delft; Zeist;
      Ede; Hengelo; Oldenzaal; Assen; Meppel; Hoogeveen; Harderwijk; Kampen; Roosendaal; Bergen op Zoom; Middelburg; Vlissingen; Terneuzen;
      Goes; Weert; Roermond; Heerlen; Purmerend; Hoorn; Den Helder; Zutphen; Winterswijk; Lelystad; Drachten; Sneek; Barendrecht`,
    words: 'FC SC VV SV Sparta+ Excelsior Fortuna Vitesse Quick Achilles Hercules Olympia Concordia Unitas Velocitas Victoria',
    surnames: `De Jong Jansen De Vries Van den Berg Van Dijk Bakker Janssen Visser Smit Meijer De Boer Mulder De Groot Bos Vos Peters Hendriks
      Van Leeuwen Dekker Brouwer De Wit Dijkstra Smits De Graaf Van der Meer Van der Linden Kok Jacobs De Haan Vermeulen Van den Heuvel
      Van der Veen Van den Broek De Bruijn Van der Heijden Schouten Van Beek Willems Van Vliet Van de Ven Hoekstra Maas Verhoeven Koster
      Van Dam Van der Wal Prins Blom Huisman Peeters Kuipers Van Wijk Post Kuiper Veenstra Kramer Van den Brink Scholten Martens Vonk Groen
      Timmermans Van Rijn Wouters Mertens Postma Boer Van Doorn Sanders Bosch Klein Molenaar Zwart Verbeek Hermans Evers Bijl Kroon Bulut
      Yildiz El Amrani Bouzid Martina Elia Esajas Doornbos Tahiri Ouali Haddou Pinas Fer Kluivert Diallo Silva Costa Nowak Jensen`,
  },
  pt: {
    towns: `Lisboa|Sporting,Atlético,CF; Porto|FC; Braga|SC; Guimarães|Vitória; Setúbal|Vitória; Famalicão|FC; Arouca|FC; Chaves|GD,Desportivo;
      Vizela|FC; Estoril; Portimão; Moreira de Cónegos; Barcelos; Funchal|União,Nacional; Coimbra|Académica,União; Leiria|União; Faro|SC;
      Olhão; Aves|Desportivo; Paços de Ferreira|FC; Covilhã|SC; Penafiel|FC; Viseu|Académico; Tondela|CD; Oliveira de Azeméis|UD;
      Mafra|CD; Torres Vedras|SC; Vila do Conde; Aveiro; Póvoa de Varzim; Matosinhos; Trofa; Felgueiras|FC; Amora|FC; Fafe|AD;
      Alverca|FC; Évora|Lusitano; Ponta Delgada; Santarém|União; Castelo Branco; Bragança|GD; Vila Real|SC; Guarda; Portalegre;
      Beja; Lagos; Loulé; Tavira; Caldas da Rainha; Peniche; Sintra; Cascais; Amadora|Estrela; Almada; Seixal; Barreiro;
      Odivelas; Loures; Gondomar|SC; Maia; Valongo; Espinho|SC; Ovar; Águeda; Figueira da Foz|Naval; Pombal; Tomar|União; Abrantes;
      Elvas|O Elvas; Sines; Montijo; Benavente; Marinha Grande; Fátima|CD; Lamego; Amarante|FC; Esposende; Freamunde|SC`,
    words: 'SC FC CD GD AD UD Académico Sporting União Desportivo Atlético Clube Recreativo Lusitano Estrela',
    surnames: `Silva Santos Ferreira Pereira Oliveira Costa Rodrigues Martins Jesus Sousa Fernandes Gonçalves Gomes Lopes Marques Alves Almeida
      Ribeiro Pinto Carvalho Teixeira Moreira Correia Mendes Nunes Soares Vieira Monteiro Cardoso Rocha Raposo Neves Coelho Cruz Cunha Pires
      Ramos Reis Simões Antunes Matos Fonseca Machado Araújo Barbosa Tavares Lourenço Castro Figueiredo Azevedo Freitas Henriques Batista
      Guerreiro Faria Leite Magalhães Campos Morais Brito Domingues Baptista Torres Miranda Valente Amaral Paiva Sá Mota Fontes Barros
      Esteves Pacheco Melo Abreu Bento Carneiro Moura Vaz Rebelo Neto Patrício Semedo Mendonça Embaló Djaló Cabral Varela Lima Souza
      Diallo Traoré Mensah Costa Dubois Rossi Novak`,
  },
}

/** Years some German clubs carry in their names; none of the famous ones. */
const YEARS = ['08', '09', '11', '12', '19', '21', '46', '48', '58', '62', '73', '1910', '1920', '1946']

/** Surnames of a few words ("De Jong") stay whole: they are listed with their particles joined. */
const PARTICLES = new Set(['De', 'Van', 'den', 'der', 'de', 'Da', 'El', 'Di', 'Del'])
function splitNames(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const names: string[] = []
  for (let i = 0; i < words.length; i++) {
    let name = words[i]!
    while (PARTICLES.has(words[i]!) && i + 1 < words.length) name += ` ${words[++i]}`
    names.push(name)
  }
  return names
}

export type Town = { name: string; not: readonly string[] }

export const towns = (country: Country): Town[] =>
  LANDS[country].towns.split(';').map((entry) => {
    const [name, not = ''] = entry.trim().split('|')
    return { name: name!.trim(), not: not ? not.split(',').map((word) => word.trim()) : [] }
  })

const words = (country: Country) => LANDS[country].words.split(/\s+/).filter(Boolean)
const surnames = new Map<string, string[]>()

/** A made-up club name for [town]: a club word its real clubs do not carry. */
export function clubName(country: Country, town: Town, random: Random): string {
  const choices = words(country).filter((word) => !town.not.includes(word.replace('+', '')))
  const word = random.pick(choices)
  if (word.endsWith('+')) return `${town.name} ${word.slice(0, -1)}`
  const first = LANDS[country].years && (word === 'FC' || word === 'FSV') && random.next() < 0.3 ? `1. ${word}` : word
  const year = LANDS[country].years && random.next() < 0.22 ? ` ${random.pick(YEARS)}` : ''
  return `${first} ${town.name}${year}`
}

/** Surnames of players from the rest of the world. */
const WORLD = `Diallo Traoré Koné Mensah Owusu Boateng Okafor Okoro Adeyemi Eze Nwosu Haddad Benali Mbaye Ndiaye Sow Camara Cissé Bamba
  Fofana Touré Petrović Jovanović Horvat Kovač Novak Nowak Kowalski Lewandowski Popescu Ionescu Papadopoulos Georgiou Yilmaz Kaya Demir
  Öztürk Andersen Nielsen Larsen Hansen Lindqvist Berg Johansson Virtanen Korhonen Ivanov Petrov Kuznetsov Shevchenko Bondarenko
  Murphy Byrne Doyle Quinn Fraser McLeod Hughes Silva Santos Souza Lima Pereira Gómez Vargas Rojas Suárez Herrera Castillo Kim Park Lee
  Tanaka Suzuki Sato Nakamura Al-Hassan Mansour Farouk Kamara Sesay Asante Appiah Amoah Takahashi Watanabe Rahman Hossain Smith Brown`

/** A player's nation: one of the seven, or 'xx' for the rest of the world. */
export type Nation = Country | 'xx'
export const NATION_FLAGS: Record<Nation, string> = { ...FLAGS, xx: '🌍' }

export function surname(nation: Nation, random: Random): string {
  if (!surnames.has(nation)) surnames.set(nation, splitNames(nation === 'xx' ? WORLD : LANDS[nation].surnames))
  return random.pick(surnames.get(nation)!)
}

/** Two colours a club plays in: shirt and trim. */
export const COLORS: readonly (readonly [string, string])[] = [
  ['#d62828', '#ffffff'], ['#1d4ed8', '#ffffff'], ['#15803d', '#ffffff'], ['#111111', '#ffd23f'], ['#ffd23f', '#111111'],
  ['#7c2d12', '#93c5fd'], ['#6d28d9', '#ffffff'], ['#ea580c', '#111111'], ['#0e7490', '#fde68a'], ['#ffffff', '#d62828'],
  ['#ffffff', '#1d4ed8'], ['#ffffff', '#111111'], ['#9f1239', '#facc15'], ['#1e3a8a', '#facc15'], ['#14532d', '#fde047'],
  ['#38bdf8', '#ffffff'], ['#b91c1c', '#111111'], ['#525252', '#ef4444'],
]
