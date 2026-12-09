#!/usr/bin/env php
<?php
/**
 * beitraege.php — die Feed-Routen gegen eine ECHTE SQL-Datenbank ausführen.
 *
 * Aufgerufen von tests/e2e/beitraege.spec.js. Wie social.php werden die
 * echten Handler eingebunden und die WordPress-Aufrufe gestellt. Anders als
 * dort ist `$wpdb` hier kein Satz Arrays, sondern SQLite im Speicher: die
 * Abfragen der Handler laufen wirklich. Ein Tippfehler im WHERE, ein
 * vergessenes `status = 'sichtbar'`, eine Sperre, die nur in eine Richtung
 * wirkt — das fällt hier auf, nicht erst im Betrieb.
 *
 * Gibt JSON auf stdout aus; Exit 1, wenn etwas nicht ausführbar ist.
 */

if ( ! extension_loaded( 'pdo_sqlite' ) ) {
    fwrite( STDERR, "pdo_sqlite fehlt — ohne Datenbank prüft dieser Prüfstand nichts\n" );
    exit( 1 );
}

$wurzel = __DIR__ . '/../..';
define( 'ABSPATH', $wurzel . '/' );
define( 'HOUR_IN_SECONDS', 3600 );
define( 'DAY_IN_SECONDS', 86400 );
define( 'ARRAY_A', 'ARRAY_A' );

class WP_Error {
    private $code; private $msg; public $data;
    public function __construct( $code = '', $msg = '', $data = array() ) { $this->code = $code; $this->msg = $msg; $this->data = $data; }
    public function get_error_code() { return $this->code; }
}
function is_wp_error( $x ) { return $x instanceof WP_Error; }

class WP_REST_Response {
    public $data; public $status; public $headers = array();
    public function __construct( $data = null, $status = 200 ) { $this->data = $data; $this->status = $status; }
    public function header( $k, $v ) { $this->headers[ $k ] = $v; }
}
class WP_REST_Request implements ArrayAccess {
    private $body; private $params;
    public function __construct( $body = array(), $params = array() ) { $this->body = $body; $this->params = $params; }
    public function get_json_params() { return $this->body; }
    public function get_param( $k ) { return $this->params[ $k ] ?? null; }
    #[\ReturnTypeWillChange] public function offsetExists( $o ) { return isset( $this->params[ $o ] ); }
    #[\ReturnTypeWillChange] public function offsetGet( $o ) { return $this->params[ $o ] ?? null; }
    #[\ReturnTypeWillChange] public function offsetSet( $o, $v ) { $this->params[ $o ] = $v; }
    #[\ReturnTypeWillChange] public function offsetUnset( $o ) { unset( $this->params[ $o ] ); }
}

function absint( $v ) { return abs( (int) $v ); }
function sanitize_key( $s ) { return preg_replace( '/[^a-z0-9_\-]/', '', strtolower( (string) $s ) ); }
function sanitize_text_field( $s ) { return trim( preg_replace( '/[\r\n\t ]+/', ' ', strip_tags( (string) $s ) ) ); }
function sanitize_textarea_field( $s ) { return trim( strip_tags( (string) $s ) ); }
function current_time( $t, $gmt = false ) { return gmdate( 'Y-m-d H:i:s' ); }
function wp_date( $f ) { return gmdate( $f ); }
function home_url( $p = '' ) { return 'https://example.test' . $p; }
function esc_html( $s ) { return htmlspecialchars( (string) $s ); }
function esc_url( $s ) { return (string) $s; }
function add_action( $h, $f ) {}
function register_rest_route( $ns, $route, $args ) { $GLOBALS['routen'][] = array( $route, $args ); }
function is_user_logged_in() { return $GLOBALS['ich'] > 0; }
function eb_avatar_url( $seed, $name = '' ) { return 'data:image/svg+xml;base64,AAAA'; }
function eb_handle_von( $id ) { return 'nutzer' . (int) $id; }
function eb_ops_notify_address() { return 'ops@example.test'; }
function wp_mail( $an, $betreff, $text ) { $GLOBALS['mails'][] = $betreff; return true; }
$GLOBALS['transients'] = array();
function get_transient( $k ) { return $GLOBALS['transients'][ $k ] ?? false; }
function set_transient( $k, $v, $t ) { $GLOBALS['transients'][ $k ] = $v; return true; }
$GLOBALS['meldungen'] = array();
function eb_notification_add( $an, $typ, $titel, $text = '', $url = '' ) { $GLOBALS['meldungen'][] = array( $an, $typ, $text ); return true; }
function eventboerse_check_rate_limit( $a, $l = 5, $w = 900 ) { return true; }

$GLOBALS['ich'] = 0;
$GLOBALS['admins'] = array( 99 );
$GLOBALS['nutzer'] = array( 1 => 'Anna', 2 => 'Ben', 3 => 'Cem', 99 => 'Betrieb' );
$GLOBALS['anhaenge'] = array( 500 => 1, 501 => 2 ); // Anhang => Besitzer
function get_current_user_id() { return (int) $GLOBALS['ich']; }
function current_user_can( $cap ) { return in_array( (int) $GLOBALS['ich'], $GLOBALS['admins'], true ); }
function get_userdata( $id ) {
    $id = (int) $id;
    return isset( $GLOBALS['nutzer'][ $id ] ) ? (object) array( 'ID' => $id, 'display_name' => $GLOBALS['nutzer'][ $id ] ) : false;
}
function wp_get_current_user() {
    $id = (int) $GLOBALS['ich'];
    return (object) array( 'ID' => $id, 'display_name' => $GLOBALS['nutzer'][ $id ] ?? '', 'user_email' => 'u' . $id . '@example.test' );
}
function get_user_meta( $id, $k, $s = false ) { return ''; }
function get_post( $id ) { return isset( $GLOBALS['anhaenge'][ (int) $id ] ) ? (object) array( 'post_type' => 'attachment' ) : null; }
function get_post_meta( $id, $k, $s = false ) { return $k === '_eb_owner_id' ? ( $GLOBALS['anhaenge'][ (int) $id ] ?? '' ) : ''; }
function wp_get_attachment_url( $id ) { return 'https://example.test/wp-content/uploads/b' . (int) $id . '.jpg'; }

/* ── $wpdb über SQLite ─────────────────────────────────────────────── */

class EB_SQLite_WPDB {
    public $prefix = 'wp_';
    public $insert_id = 0;
    public $pdo;
    public $abfragen = array();
    public function __construct() {
        $this->pdo = new PDO( 'sqlite::memory:' );
        $this->pdo->setAttribute( PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION );
    }
    public function get_charset_collate() { return ''; }
    public function prepare( $sql, ...$args ) {
        if ( count( $args ) === 1 && is_array( $args[0] ) ) { $args = $args[0]; }
        $i = 0;
        return preg_replace_callback( '/%[ds]/', function ( $m ) use ( &$i, $args ) {
            $v = $args[ $i++ ] ?? '';
            return $m[0] === '%d' ? (string) (int) $v : $this->pdo->quote( (string) $v );
        }, $sql );
    }
    private function sql( $sql ) {
        $this->abfragen[] = $sql;
        // MySQL → SQLite: nur, was die Handler tatsächlich benutzen.
        return str_replace( 'INSERT IGNORE INTO', 'INSERT OR IGNORE INTO', $sql );
    }
    public function query( $sql ) { return $this->pdo->exec( $this->sql( $sql ) ); }
    public function get_results( $sql, $o = null ) { return $this->pdo->query( $this->sql( $sql ) )->fetchAll( PDO::FETCH_ASSOC ); }
    public function get_row( $sql, $o = null ) { $r = $this->get_results( $sql ); return $r ? $r[0] : null; }
    public function get_col( $sql ) { return $this->pdo->query( $this->sql( $sql ) )->fetchAll( PDO::FETCH_COLUMN, 0 ); }
    public function get_var( $sql ) { $v = $this->pdo->query( $this->sql( $sql ) )->fetchColumn(); return $v === false ? null : $v; }
    public function insert( $tab, $daten ) {
        $k = array_keys( $daten );
        $st = $this->pdo->prepare( "INSERT INTO {$tab} (" . implode( ',', $k ) . ') VALUES (' . implode( ',', array_fill( 0, count( $k ), '?' ) ) . ')' );
        $ok = $st->execute( array_values( $daten ) );
        $this->insert_id = (int) $this->pdo->lastInsertId();
        return $ok ? 1 : false;
    }
    public function update( $tab, $daten, $wo ) {
        $set = implode( ',', array_map( function ( $k ) { return "$k = ?"; }, array_keys( $daten ) ) );
        $w   = implode( ' AND ', array_map( function ( $k ) { return "$k = ?"; }, array_keys( $wo ) ) );
        return $this->pdo->prepare( "UPDATE {$tab} SET {$set} WHERE {$w}" )->execute( array_merge( array_values( $daten ), array_values( $wo ) ) );
    }
    public function delete( $tab, $wo ) {
        $w = implode( ' AND ', array_map( function ( $k ) { return "$k = ?"; }, array_keys( $wo ) ) );
        $st = $this->pdo->prepare( "DELETE FROM {$tab} WHERE {$w}" );
        $st->execute( array_values( $wo ) );
        return $st->rowCount();
    }
}
$GLOBALS['wpdb'] = new EB_SQLite_WPDB();
global $wpdb;

/* ── Quelltext laden ───────────────────────────────────────────────── */

// Aus freunde-gruppen.php nur, was gebraucht wird: Karte und Fehlerform.
function eb_social_fehler( $code, $status, $text ) {
    return new WP_REST_Response( array( 'error' => $code, 'message' => $text ), $status );
}
$fg = file_get_contents( $wurzel . '/includes/social/freunde-gruppen.php' );
if ( ! preg_match( '/function eb_person_karte\(.*?\n}\n/s', $fg, $m ) ) {
    fwrite( STDERR, "eb_person_karte nicht gefunden\n" ); exit( 1 );
}
eval( $m[0] );
require $wurzel . '/includes/social/beitraege.php';
require $wurzel . '/includes/social/beitraege-routen.php';

/* Die Tabellen aus DEMSELBEN SQL wie im Betrieb — nur in SQLite-Mundart.
   So prüft der Stand auch, dass die Spalten, die die Handler schreiben,
   in der Definition stehen. */
foreach ( eb_beitrag_tabellen_sql() as $ddl ) {
    $ddl = str_replace( 'id bigint(20) unsigned NOT NULL AUTO_INCREMENT,', 'id INTEGER PRIMARY KEY AUTOINCREMENT,', $ddl );
    $ddl = preg_replace( '/,\s*PRIMARY KEY\s+\(id\)/', '', $ddl );
    $ddl = preg_replace( '/,\s*KEY \w+ \([^)]*\)/', '', $ddl );
    $ddl = str_replace( ' unsigned', '', $ddl );
    $wpdb->pdo->exec( rtrim( $ddl, "; \n" ) );
}
$wpdb->pdo->exec( "CREATE TABLE wp_eb_friendships (id INTEGER PRIMARY KEY, user_low INT, user_high INT, requester_id INT, status TEXT)" );
$wpdb->pdo->exec( "CREATE TABLE wp_eb_content_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, content_type TEXT, content_id INT, content_url TEXT, reason TEXT, explanation TEXT, reporter_name TEXT, reporter_email TEXT, good_faith INT, status TEXT, created_at TEXT)" );

function als( $id ) { $GLOBALS['ich'] = $id; }
function ruf( $fn, $body = array(), $params = array() ) {
    $r = $fn( new WP_REST_Request( $body, $params ) );
    if ( is_wp_error( $r ) ) { return array( 'status' => 429, 'daten' => array() ); }
    return array( 'status' => $r->status, 'daten' => $r->data, 'kopf' => $r->headers );
}

$aus = array();

// Routen
$aus['routen'] = array_map( function ( $r ) { return $r[0]; }, $GLOBALS['routen'] ?? array() );
eb_beitrag_routen_registrieren();
$aus['routen'] = array();
foreach ( $GLOBALS['routen'] as $r ) {
    $defs = isset( $r[1]['methods'] ) ? array( $r[1] ) : $r[1];
    foreach ( $defs as $d ) { $aus['routen'][] = $d['methods'] . ' ' . $r[0] . ' ' . $d['permission_callback']; }
}

// Anlegen
als( 1 );
$aus['anlegen']       = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'ankuendigung', 'inhalt' => "Hallo <b>Welt</b> #hochzeit", 'bildId' => 500 ) );
$aus['fremdesBild']   = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'ankuendigung', 'inhalt' => 'x', 'bildId' => 501 ) );
$aus['falscherTyp']   = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'werbung', 'inhalt' => 'x' ) );
$aus['leer']          = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'met', 'inhalt' => '   ' ) );
$aus['zuLang']        = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'met', 'inhalt' => str_repeat( 'a', 2001 ) ) );
$aus['suche']         = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'suche-dienstleister', 'inhalt' => 'Suche DJ', 'titel' => 'DJ', 'datum' => '2027-05-01', 'budget' => '800€' ) );
$aus['schlechtesDatum'] = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'met', 'inhalt' => 'y', 'datum' => '1. Mai' ) );
$erste = $aus['anlegen']['daten']['beitrag']['id'] ?? 0;

// Grenze: 10 pro Stunde. Drei stehen schon, sieben gehen noch, der elfte nicht.
for ( $i = 0; $i < 7; $i++ ) { ruf( 'eb_beitrag_anlegen', array( 'typ' => 'met', 'inhalt' => 'n' . $i ) ); }
$aus['grenze'] = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'met', 'inhalt' => 'zu viel' ) );

// Liste als Gast
als( 0 );
$aus['gast'] = ruf( 'eb_beitraege_liste' );
$aus['seite2'] = ruf( 'eb_beitraege_liste', array(), array( 'vor' => $aus['gast']['daten']['beitraege'][4]['id'] ?? 0 ) );
$aus['nurTyp'] = ruf( 'eb_beitraege_liste', array(), array( 'typ' => 'suche-dienstleister' ) );

// Likes
als( 2 );
$aus['like1'] = ruf( 'eb_beitrag_like', array(), array( 'id' => $erste ) );
als( 3 );
$aus['like2'] = ruf( 'eb_beitrag_like', array(), array( 'id' => $erste ) );
$aus['unlike'] = ruf( 'eb_beitrag_like', array(), array( 'id' => $erste ) );
als( 2 );
$aus['listeBen'] = ruf( 'eb_beitraege_liste', array(), array( 'autor' => 1 ) );

// Kommentare
$aus['kommentar'] = ruf( 'eb_beitrag_kommentieren', array( 'inhalt' => 'Toll <script>x</script>' ), array( 'id' => $erste ) );
$kid = $aus['kommentar']['daten']['kommentar']['id'] ?? 0;
als( 3 );
$aus['kommentarCem'] = ruf( 'eb_beitrag_kommentieren', array( 'inhalt' => 'Ich auch' ), array( 'id' => $erste ) );
$aus['fremdLoeschen'] = ruf( 'eb_beitrag_kommentar_loeschen', array(), array( 'id' => $erste, 'kid' => $kid ) );
als( 1 ); // Verfasserin des Beitrags darf Kommentare unter ihm löschen
$aus['autorinLoescht'] = ruf( 'eb_beitrag_kommentar_loeschen', array(), array( 'id' => $erste, 'kid' => $kid ) );
als( 0 );
$aus['kommentareGast'] = ruf( 'eb_beitrag_kommentare', array(), array( 'id' => $erste ) );

// Sperre: Cem blockiert Anna → Cem sieht Anna nicht, Anna sieht Cems Kommentar nicht.
$wpdb->pdo->exec( "INSERT INTO wp_eb_friendships (user_low, user_high, requester_id, status) VALUES (1, 3, 3, 'blocked')" );
als( 3 );
$aus['gesperrtListe']  = ruf( 'eb_beitraege_liste' );
$aus['gesperrtLike']   = ruf( 'eb_beitrag_like', array(), array( 'id' => $erste ) );
$aus['gesperrtKomm']   = ruf( 'eb_beitrag_kommentieren', array( 'inhalt' => 'hey' ), array( 'id' => $erste ) );
als( 1 );
$aus['annaKommentare'] = ruf( 'eb_beitrag_kommentare', array(), array( 'id' => $erste ) );
$wpdb->pdo->exec( "DELETE FROM wp_eb_friendships" );

// Melden
als( 2 );
$aus['melden']        = ruf( 'eb_beitrag_melden', array( 'grund' => 'spam' ), array( 'id' => $erste ) );
$aus['meldenOhne']    = ruf( 'eb_beitrag_melden', array( 'grund' => 'mag-ich-nicht' ), array( 'id' => $erste ) );
$aus['meldung']       = $wpdb->get_row( "SELECT content_type, content_id, reason FROM wp_eb_content_reports" );
$aus['mails']         = $GLOBALS['mails'] ?? array();

// Löschen
als( 2 );
$aus['fremdBeitrag']  = ruf( 'eb_beitrag_loeschen', array(), array( 'id' => $erste ) );
als( 99 );
$aus['betrieb']       = ruf( 'eb_beitrag_loeschen', array(), array( 'id' => $aus['suche']['daten']['beitrag']['id'] ) );
als( 1 );
$aus['eigenerWeg']    = ruf( 'eb_beitrag_loeschen', array(), array( 'id' => $erste ) );
$aus['danachLike']    = ruf( 'eb_beitrag_like', array(), array( 'id' => $erste ) );
$aus['restLikes']     = (int) $wpdb->get_var( "SELECT COUNT(*) FROM wp_eb_post_likes WHERE post_id = " . (int) $erste );
$aus['restKommentare']= (int) $wpdb->get_var( "SELECT COUNT(*) FROM wp_eb_post_comments WHERE post_id = " . (int) $erste );

// Konto löschen: Bens Like und Kommentar verschwinden, Zähler stimmen.
als( 1 );
$zweiter = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'event', 'inhalt' => 'neu' ) );
$aus['nachGrenze'] = $zweiter['status'];
$wpdb->pdo->exec( "UPDATE wp_eb_posts SET created_at = '2000-01-01 00:00:00'" );
$zweiter = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'event', 'inhalt' => 'neu' ) );
$zid = $zweiter['daten']['beitrag']['id'] ?? 0;
als( 2 );
ruf( 'eb_beitrag_like', array(), array( 'id' => $zid ) );
ruf( 'eb_beitrag_kommentieren', array( 'inhalt' => 'bye' ), array( 'id' => $zid ) );
eb_beitraege_konto_loeschen( 2 );
$aus['nachKontoLoeschen'] = $wpdb->get_row( "SELECT likes, kommentare FROM wp_eb_posts WHERE id = " . (int) $zid );
eb_beitraege_konto_loeschen( 1 );
$aus['annaRest'] = (int) $wpdb->get_var( "SELECT COUNT(*) FROM wp_eb_posts WHERE user_id = 1" );

// Folgen
als( 0 );
$aus['folgenGast']     = ruf( 'eb_folgen_lesen', array(), array( 'id' => 3 ) );
als( 2 );
$aus['folgen']         = ruf( 'eb_folgen_umschalten', array(), array( 'id' => 3 ) );
als( 99 );
$aus['folgen2']        = ruf( 'eb_folgen_umschalten', array(), array( 'id' => 3 ) );
als( 2 );
$aus['folgenStand']    = ruf( 'eb_folgen_lesen', array(), array( 'id' => 3 ) );
$aus['entfolgen']      = ruf( 'eb_folgen_umschalten', array(), array( 'id' => 3 ) );
$aus['selbst']         = ruf( 'eb_folgen_umschalten', array(), array( 'id' => 2 ) );
$aus['unbekannt']      = ruf( 'eb_folgen_umschalten', array(), array( 'id' => 4711 ) );
$wpdb->pdo->exec( "INSERT INTO wp_eb_friendships (user_low, user_high, requester_id, status) VALUES (2, 3, 3, 'blocked')" );
$aus['gesperrtFolgen'] = ruf( 'eb_folgen_umschalten', array(), array( 'id' => 3 ) );
$wpdb->pdo->exec( "DELETE FROM wp_eb_friendships" );
als( 3 );
ruf( 'eb_folgen_umschalten', array(), array( 'id' => 99 ) );
eb_beitraege_konto_loeschen( 99 );
$aus['folgenNachLoeschen'] = (int) $wpdb->get_var( "SELECT COUNT(*) FROM wp_eb_follows WHERE follower_id = 99 OR followed_id = 99" );

// „Folge ich": nur Gefolgte und ich selbst; Gäste bekommen 401.
als( 0 );
$aus['folgeGast'] = ruf( 'eb_beitraege_liste', array(), array( 'folge' => 1 ) );
als( 3 );
$von3 = ruf( 'eb_beitrag_anlegen', array( 'typ' => 'met', 'inhalt' => 'von drei' ) );
als( 2 );
$aus['folgeLeer'] = ruf( 'eb_beitraege_liste', array(), array( 'folge' => 1 ) );
ruf( 'eb_folgen_umschalten', array(), array( 'id' => 3 ) );
$aus['folgeListe'] = ruf( 'eb_beitraege_liste', array(), array( 'folge' => 1 ) );
als( 3 );
$aus['folgeEigene'] = ruf( 'eb_beitraege_liste', array(), array( 'folge' => 1 ) );
$aus['von3'] = $von3['daten']['beitrag']['id'] ?? 0;

$aus['meldungen'] = $GLOBALS['meldungen'];
echo json_encode( $aus, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT );
