#!/usr/bin/env php
<?php
/**
 * assetlinks.php — prüft die Android-Zuordnungsdatei gegen den ECHTEN Code.
 *
 * Gleiche Anordnung wie aasa.php: die Funktionen werden aus functions.php
 * herausgeschnitten, `header()` & Co. zeigen auf Testfassungen, und jeder
 * Fall läuft in einem eigenen Prozess, weil die Ausgabe mit `exit` endet.
 */

$wurzel = __DIR__ . '/../..';
$src    = file_get_contents( $wurzel . '/functions.php' );

function funktion( $src, $name ) {
    $start = strpos( $src, "function $name(" );
    if ( $start === false ) {
        fwrite( STDERR, "Funktion $name nicht gefunden\n" );
        exit( 1 );
    }
    $i = strpos( $src, '{', $start );
    $tiefe = 0;
    for ( $j = $i; $j < strlen( $src ); $j++ ) {
        if ( $src[ $j ] === '{' ) { $tiefe++; }
        elseif ( $src[ $j ] === '}' ) { $tiefe--; if ( ! $tiefe ) { break; } }
    }
    return substr( $src, $start, $j - $start + 1 );
}

$fall = getenv( 'EB_AL_FALL' );
if ( $fall !== false ) {
    $teile = array(
        funktion( $src, 'eb_android_fingerabdruecke' ),
        funktion( $src, 'eb_android_paket' ),
        funktion( $src, 'eb_android_zuordnung_ausliefern' ),
    );
    if ( $fall !== 'ohne' ) { define( 'EB_ANDROID_CERT_SHA256', $fall ); }
    if ( getenv( 'EB_AL_PAKET' ) ) { define( 'EB_ANDROID_PACKAGE', getenv( 'EB_AL_PAKET' ) ); }

    $stubs = '
    namespace EbTest;
    $GLOBALS["eb_kopf"] = array();
    $GLOBALS["eb_status"] = null;
    function header( $h, $ersetzen = true, $code = 0 ) { $GLOBALS["eb_kopf"][] = $h; }
    function status_header( $c ) { $GLOBALS["eb_status"] = $c; }
    function wp_json_encode( $d ) { return json_encode( $d ); }
    ';
    eval( $stubs . "\n" . implode( "\n", $teile ) );

    register_shutdown_function( function () {
        $rumpf = ob_get_clean();
        echo json_encode( array(
            'status' => $GLOBALS['eb_status'],
            'kopf'   => $GLOBALS['eb_kopf'],
            'rumpf'  => $rumpf,
        ) );
    } );
    ob_start();
    \EbTest\eb_android_zuordnung_ausliefern();
    exit( 0 );
}

function fall( $abdruck, $paket = null ) {
    $php = PHP_BINARY . ' ' . escapeshellarg( __FILE__ );
    $env = 'EB_AL_FALL=' . escapeshellarg( $abdruck );
    if ( $paket !== null ) { $env .= ' EB_AL_PAKET=' . escapeshellarg( $paket ); }
    $aus = shell_exec( $env . ' ' . $php . ' 2>/dev/null' );
    $d = json_decode( (string) $aus, true );
    return is_array( $d ) ? $d : array( 'fehler' => 'unlesbar', 'roh' => $aus );
}

$a = implode( ':', array_fill( 0, 32, 'AB' ) );
$b = implode( ':', array_fill( 0, 32, '0f' ) );   // klein geschrieben
echo json_encode( array(
    'ohne'         => fall( 'ohne' ),
    'platzhalter'  => fall( 'YOUR_SHA256_HERE' ),
    'zuKurz'       => fall( 'AB:CD:EF' ),
    'einer'        => fall( $a ),
    'zwei'         => fall( $a . ', ' . $b ),
    'einerKaputt'  => fall( $a . ',XX:YY' ),
    'boesesPaket'  => fall( $a, 'de.x/../etc' ),
), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ), "\n";
