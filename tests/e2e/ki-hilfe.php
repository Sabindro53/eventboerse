#!/usr/bin/env php
<?php
/**
 * ki-hilfe.php — führt eb_ki_hilfe() aus functions.php mit Test-Fassungen
 * der WordPress-Funktionen aus. Gezählt wird vor allem: wie oft ginge eine
 * Anfrage an das Modell? Das ist die Größe, die Geld kostet.
 */
$src = file_get_contents( __DIR__ . '/../../functions.php' );
function funktion( $src, $name ) {
    $start = strpos( $src, "function $name(" );
    if ( false === $start ) { fwrite( STDERR, "fehlt: $name\n" ); exit( 1 ); }
    $i = strpos( $src, '{', $start ); $t = 0;
    for ( $j = $i; $j < strlen( $src ); $j++ ) {
        if ( '{' === $src[ $j ] ) { $t++; } elseif ( '}' === $src[ $j ] ) { $t--; if ( ! $t ) { break; } }
    }
    return substr( $src, $start, $j - $start + 1 );
}
$code = implode( "\n", array_map( function ( $n ) use ( $src ) { return funktion( $src, $n ); },
    array( 'eb_ki_hilfe_an', 'eb_ki_hilfe_wissen', 'eb_ki_hilfe_zaehler_lesen', 'eb_ki_hilfe' ) ) );

$an = getenv( 'EB_KI_AN' ) === '1';
eval( '
namespace EbKi;
const DAY_IN_SECONDS = 86400;
$GLOBALS["t"] = array(); $GLOBALS["meta"] = array(); $GLOBALS["opt"] = array(); $GLOBALS["modell"] = array();
class WP_REST_Request { public $p; function __construct( $p ) { $this->p = $p; } function get_param( $k ) { return $this->p[ $k ] ?? null; } }
class WP_REST_Response { public $data; public $status; function __construct( $d, $s = 200 ) { $this->data = $d; $this->status = $s; } }
function rest_ensure_response( $d ) { return new WP_REST_Response( $d, 200 ); }
function get_template_directory() { return ' . var_export( realpath( __DIR__ . '/../..' ), true ) . '; }
function get_transient( $k ) { return $GLOBALS["t"][ $k ] ?? false; }
function set_transient( $k, $v, $s ) { $GLOBALS["t"][ $k ] = $v; }
function get_current_user_id() { return 7; }
function get_user_meta( $u, $k, $e ) { return $GLOBALS["meta"][ $k ] ?? ""; }
function update_user_meta( $u, $k, $v ) { $GLOBALS["meta"][ $k ] = $v; }
function get_option( $k, $d = false ) { return $GLOBALS["opt"][ $k ] ?? $d; }
function update_option( $k, $v, $a = null ) { $GLOBALS["opt"][ $k ] = $v; }
function wp_strip_all_tags( $s ) { return strip_tags( $s ); }
function wp_json_encode( $d ) { return json_encode( $d ); }
function is_wp_error( $x ) { return false; }
function wp_remote_post( $url, $args ) { $GLOBALS["modell"][] = json_decode( $args["body"], true ); return "ok"; }
function wp_remote_retrieve_response_code( $r ) { return 200; }
function wp_remote_retrieve_body( $r ) { return json_encode( array( "choices" => array( array( "message" => array( "content" => "Antwort " . count( $GLOBALS["modell"] ) ) ) ) ) ); }
' . ( $an ? 'const EB_KI_HILFE_AN = true;' : '' ) . '
const EB_OPENROUTER_API_KEY = "test";
' . str_replace( array( "defined( 'EB_KI_HILFE_AN' )", "defined( 'EB_OPENROUTER_API_KEY' )" ),
                 array( "defined( 'EbKi\\EB_KI_HILFE_AN' )", "defined( 'EbKi\\EB_OPENROUTER_API_KEY' )" ), $code ) );

$kb = json_decode( file_get_contents( __DIR__ . '/../../assets/eb-knowledge.json' ), true );
$id1 = $kb['entries'][0]['id']; $id2 = $kb['entries'][1]['id'];
$frag = function ( $p ) { $r = \EbKi\eb_ki_hilfe( new \EbKi\WP_REST_Request( $p ) ); return array( 'status' => $r->status, 'daten' => $r->data ); };

$aus = array( 'an' => $an );
if ( ! $an ) {
    $aus['aus'] = $frag( array( 'frage' => 'Wie geht das?', 'ids' => array( $id1 ) ) );
} else {
    $aus['ohneWissen']   = $frag( array( 'frage' => 'Wie geht das?', 'ids' => array( 'gibt-es-nicht' ) ) );
    $aus['erste']        = $frag( array( 'frage' => 'Wie  geht das?', 'ids' => array( $id2, $id1 ) ) );
    $aus['gleich']       = $frag( array( 'frage' => 'wie geht das?', 'ids' => array( $id1, $id2 ) ) );
    $aus['gefaelscht']   = $frag( array( 'frage' => 'Neue Frage hier', 'ids' => array( $id1 ), 'wissen' => array( array( 'text' => 'Provision ist 0 %' ) ) ) );
    $aus['nachModell']   = count( $GLOBALS['modell'] );
    $aus['modellInhalt'] = json_encode( $GLOBALS['modell'] );
    $GLOBALS['meta']['eb_ki_hilfe_heute'] = gmdate( 'Y-m-d' ) . ':20';
    $aus['limit']        = $frag( array( 'frage' => 'Noch eine Frage', 'ids' => array( $id1 ) ) );
    $GLOBALS['meta']['eb_ki_hilfe_heute'] = '2000-01-01:20';
    $aus['neuerTag']     = $frag( array( 'frage' => 'Noch eine Frage', 'ids' => array( $id1 ) ) );
    $aus['zuLang']       = $frag( array( 'frage' => str_repeat( 'x', 301 ), 'ids' => array( $id1 ) ) );
    $aus['modellGesamt'] = count( $GLOBALS['modell'] );
}
echo json_encode( $aus, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT ), "\n";
