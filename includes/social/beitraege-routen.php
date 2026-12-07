<?php
/**
 * REST-Routen für Beiträge im Feed.
 *
 *   GET    /beitraege                         öffentlich, 20 pro Seite, ?vor=<id> ?autor=<id> ?typ=
 *                                              ?folge=1 (angemeldet): nur Leute, denen ich folge, und ich selbst
 *   POST   /beitraege                         angemeldet, 10 pro Stunde
 *   DELETE /beitraege/<id>                    Verfasser oder Betreiber
 *   POST   /beitraege/<id>/like               angemeldet, schaltet um
 *   GET    /beitraege/<id>/kommentare         öffentlich
 *   POST   /beitraege/<id>/kommentare         angemeldet, 60 pro Stunde
 *   DELETE /beitraege/<id>/kommentare/<kid>   Verfasser des Kommentars, des Beitrags oder Betreiber
 *   POST   /beitraege/<id>/melden             angemeldet, landet in eb_content_reports
 *   GET    /folgen/<id>                       öffentlich: Zahl der Folgenden, und ob ich folge
 *   POST   /folgen/<id>                       angemeldet, schaltet um
 *
 * „Nicht gefunden" gilt auch für Beiträge, die es gibt, die der Fragende
 * aber wegen einer Sperre nicht sehen darf — wie bei den Gruppen.
 *
 * @package Eventboerse
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

function eb_beitrag_nicht_gefunden() {
    return eb_social_fehler( 'nicht_gefunden', 404, 'Beitrag nicht gefunden.' );
}

/** Text säubern und auf Länge prüfen. Gibt '' zurück, wenn ungültig. */
function eb_beitrag_text( $roh, $max ) {
    $t = trim( sanitize_textarea_field( (string) $roh ) );
    if ( $t === '' || mb_strlen( $t ) > $max ) {
        return '';
    }
    return $t;
}

/**
 * Eine Benachrichtigung an $an — nie an sich selbst, und dieselbe
 * ($schluessel) höchstens einmal am Tag. Wer ein Like zehnmal an- und
 * ausschaltet, soll keine zehn Meldungen erzeugen.
 */
function eb_beitrag_benachrichtigen( $an, $typ, $titel, $text, $pfad, $schluessel ) {
    $an = absint( $an );
    if ( ! $an || $an === get_current_user_id() || ! function_exists( 'eb_notification_add' ) ) {
        return false;
    }
    $merk = 'eb_bn_' . md5( $schluessel );
    if ( get_transient( $merk ) ) {
        return false;
    }
    set_transient( $merk, 1, DAY_IN_SECONDS );
    return eb_notification_add( $an, $typ, $titel, $text, home_url( $pfad ) );
}

function eb_beitrag_wer() {
    $u = wp_get_current_user();
    return ( $u && $u->display_name ) ? $u->display_name : 'Jemand';
}

/* ── Lesen ──────────────────────────────────────────────────────────── */

function eb_beitraege_liste( WP_REST_Request $request ) {
    global $wpdb;
    $ich   = get_current_user_id();
    $p     = $wpdb->prefix;
    $wo    = array( "status = 'sichtbar'" );
    $werte = array();

    $vor = absint( $request->get_param( 'vor' ) );
    if ( $vor ) {
        $wo[]    = 'id < %d';
        $werte[] = $vor;
    }
    $autor = absint( $request->get_param( 'autor' ) );
    if ( $autor ) {
        $wo[]    = 'user_id = %d';
        $werte[] = $autor;
    }
    $typ = sanitize_key( (string) $request->get_param( 'typ' ) );
    if ( $typ !== '' && in_array( $typ, eb_beitrag_typen(), true ) ) {
        $wo[]    = 'typ = %s';
        $werte[] = $typ;
    }
    // „Folge ich": nur Beiträge von Leuten, denen ich folge, plus meine
    // eigenen (wie bei Instagram erscheint der eigene Beitrag sofort).
    // Ohne Anmeldung gibt es kein „ich" — dann 401 statt eines leeren Feeds,
    // damit der Client zur Anmeldung führen kann.
    if ( $request->get_param( 'folge' ) ) {
        if ( ! $ich ) {
            return eb_social_fehler( 'nicht_angemeldet', 401, 'Bitte melde dich an, um zu sehen, wem du folgst.' );
        }
        $wo[]    = "( user_id = %d OR user_id IN ( SELECT followed_id FROM {$p}eb_follows WHERE follower_id = %d ) )";
        $werte[] = $ich;
        $werte[] = $ich;
    }
    $gesperrt = eb_beitrag_gesperrte_ids( $ich );
    if ( $gesperrt ) {
        $wo[] = 'user_id NOT IN (' . implode( ',', array_map( 'absint', $gesperrt ) ) . ')';
    }

    $sql = "SELECT * FROM {$p}eb_posts WHERE " . implode( ' AND ', $wo ) . ' ORDER BY id DESC LIMIT 21';
    $rows = $werte ? $wpdb->get_results( $wpdb->prepare( $sql, $werte ), ARRAY_A )
                   : $wpdb->get_results( $sql, ARRAY_A );
    $rows = (array) $rows;
    $weiter = count( $rows ) > 20;
    $rows = array_slice( $rows, 0, 20 );

    $geliked = array();
    if ( $ich && $rows ) {
        $ids = implode( ',', array_map( function ( $r ) { return absint( $r['id'] ); }, $rows ) );
        $geliked = array_map( 'intval', (array) $wpdb->get_col( $wpdb->prepare(
            "SELECT post_id FROM {$p}eb_post_likes WHERE user_id = %d AND post_id IN ({$ids})", $ich
        ) ) );
    }

    $raus = array();
    foreach ( $rows as $r ) {
        $k = eb_beitrag_karte( $r, $ich, in_array( (int) $r['id'], $geliked, true ) );
        if ( $k ) {
            $raus[] = $k;
        }
    }
    $antwort = new WP_REST_Response( array(
        'beitraege' => $raus,
        'weiter'    => $weiter && $rows ? (int) end( $rows )['id'] : 0,
    ), 200 );
    $antwort->header( 'Cache-Control', $ich ? 'no-store, private' : 'public, max-age=30' );
    return $antwort;
}

/* ── Schreiben ──────────────────────────────────────────────────────── */

function eb_beitrag_anlegen( WP_REST_Request $request ) {
    global $wpdb;
    $ich = get_current_user_id();
    $d   = (array) $request->get_json_params();

    if ( eb_beitrag_letzte_stunde( 'eb_posts', $ich ) >= eb_beitrag_grenzen()['beitraege'] ) {
        return eb_social_fehler( 'zu_viele', 429, 'Du hast in der letzten Stunde schon viele Beiträge geschrieben. Bitte versuch es später.' );
    }

    $typ = sanitize_key( (string) ( $d['typ'] ?? '' ) );
    if ( ! in_array( $typ, eb_beitrag_typen(), true ) ) {
        return eb_social_fehler( 'ungueltig', 400, 'Unbekannte Beitragsart.' );
    }
    $inhalt = eb_beitrag_text( $d['inhalt'] ?? '', 2000 );
    if ( $inhalt === '' ) {
        return eb_social_fehler( 'ungueltig', 400, 'Bitte schreib 1 bis 2.000 Zeichen.' );
    }
    $bild_id = absint( $d['bildId'] ?? 0 );
    if ( $bild_id && ! eb_beitrag_bild_gehoert( $bild_id, $ich ) ) {
        return eb_social_fehler( 'ungueltig', 400, 'Das Bild gehört nicht zu deinem Konto.' );
    }
    $datum = (string) ( $d['datum'] ?? '' );
    if ( $datum !== '' && ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $datum ) ) {
        $datum = '';
    }
    $kurz = function ( $feld, $max ) use ( $d ) {
        return mb_substr( trim( sanitize_text_field( (string) ( $d[ $feld ] ?? '' ) ) ), 0, $max );
    };

    $ok = $wpdb->insert( $wpdb->prefix . 'eb_posts', array(
        'user_id'    => $ich,
        'typ'        => $typ,
        'inhalt'     => $inhalt,
        'bild_id'    => $bild_id,
        'titel'      => $kurz( 'titel', 160 ),
        'kategorie'  => $kurz( 'kategorie', 60 ),
        'ort'        => $kurz( 'ort', 160 ),
        'datum'      => $datum !== '' ? $datum : null,
        'budget'     => $kurz( 'budget', 30 ),
        'anlass'     => $kurz( 'anlass', 160 ),
        'status'     => 'sichtbar',
        'created_at' => current_time( 'mysql', true ),
    ) );
    if ( ! $ok ) {
        return eb_social_fehler( 'fehler', 500, 'Der Beitrag konnte nicht gespeichert werden.' );
    }
    $row = eb_beitrag_laden( (int) $wpdb->insert_id );
    return new WP_REST_Response( array( 'beitrag' => eb_beitrag_karte( $row, $ich ) ), 201 );
}

function eb_beitrag_loeschen( WP_REST_Request $request ) {
    $ich = get_current_user_id();
    $row = eb_beitrag_laden( $request['id'] );
    if ( ! $row || ! eb_beitrag_darf_sehen( $row, $ich ) ) {
        return eb_beitrag_nicht_gefunden();
    }
    if ( (int) $row['user_id'] !== $ich && ! current_user_can( 'manage_options' ) ) {
        return eb_social_fehler( 'nicht_erlaubt', 403, 'Nur der Verfasser kann diesen Beitrag löschen.' );
    }
    eb_beitrag_entfernen( (int) $row['id'] );
    return new WP_REST_Response( array( 'success' => true ), 200 );
}

function eb_beitrag_like( WP_REST_Request $request ) {
    global $wpdb;
    $ich = get_current_user_id();
    $row = eb_beitrag_laden( $request['id'] );
    if ( ! $row || ! eb_beitrag_darf_sehen( $row, $ich ) ) {
        return eb_beitrag_nicht_gefunden();
    }
    $tab = $wpdb->prefix . 'eb_post_likes';
    $hat = (int) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$tab} WHERE post_id = %d AND user_id = %d", (int) $row['id'], $ich
    ) );
    if ( $hat ) {
        $wpdb->delete( $tab, array( 'post_id' => (int) $row['id'], 'user_id' => $ich ), array( '%d', '%d' ) );
    } else {
        // INSERT IGNORE: ein Doppelklick aus zwei Tabs ergibt keinen Fehler.
        $wpdb->query( $wpdb->prepare(
            "INSERT IGNORE INTO {$tab} (post_id, user_id, created_at) VALUES (%d, %d, %s)",
            (int) $row['id'], $ich, current_time( 'mysql', true )
        ) );
    }
    $z = eb_beitrag_zaehler_auffrischen( (int) $row['id'] );
    if ( ! $hat ) {
        eb_beitrag_benachrichtigen( $row['user_id'], 'like', 'Neues Like',
            eb_beitrag_wer() . ' gefällt dein Beitrag.', '/aktuelles', 'like|' . $row['id'] . '|' . $ich );
    }
    return new WP_REST_Response( array( 'geliked' => ! $hat, 'likes' => $z['likes'] ), 200 );
}

/* ── Kommentare ─────────────────────────────────────────────────────── */

function eb_beitrag_kommentar_karte( $k, $ich, $post_autor ) {
    $autor = eb_person_karte( (int) $k['user_id'] );
    if ( ! $autor ) {
        return null;
    }
    return array(
        'id'       => (int) $k['id'],
        'inhalt'   => (string) $k['inhalt'],
        'zeit'     => eb_beitrag_iso( $k['created_at'] ),
        'autor'    => $autor,
        'loeschbar'=> $ich && ( (int) $k['user_id'] === $ich || (int) $post_autor === $ich ),
    );
}

function eb_beitrag_kommentare( WP_REST_Request $request ) {
    global $wpdb;
    $ich = get_current_user_id();
    $row = eb_beitrag_laden( $request['id'] );
    if ( ! $row || ! eb_beitrag_darf_sehen( $row, $ich ) ) {
        return eb_beitrag_nicht_gefunden();
    }
    $rows = (array) $wpdb->get_results( $wpdb->prepare(
        "SELECT * FROM {$wpdb->prefix}eb_post_comments WHERE post_id = %d ORDER BY id ASC LIMIT 200",
        (int) $row['id']
    ), ARRAY_A );
    $gesperrt = eb_beitrag_gesperrte_ids( $ich );
    $raus = array();
    foreach ( $rows as $k ) {
        if ( in_array( (int) $k['user_id'], $gesperrt, true ) ) {
            continue;
        }
        $karte = eb_beitrag_kommentar_karte( $k, $ich, $row['user_id'] );
        if ( $karte ) {
            $raus[] = $karte;
        }
    }
    return new WP_REST_Response( array( 'kommentare' => $raus ), 200 );
}

function eb_beitrag_kommentieren( WP_REST_Request $request ) {
    global $wpdb;
    $ich = get_current_user_id();
    $row = eb_beitrag_laden( $request['id'] );
    if ( ! $row || ! eb_beitrag_darf_sehen( $row, $ich ) ) {
        return eb_beitrag_nicht_gefunden();
    }
    if ( eb_beitrag_letzte_stunde( 'eb_post_comments', $ich ) >= eb_beitrag_grenzen()['kommentare'] ) {
        return eb_social_fehler( 'zu_viele', 429, 'Du hast in der letzten Stunde schon viele Kommentare geschrieben.' );
    }
    $d = (array) $request->get_json_params();
    $inhalt = eb_beitrag_text( $d['inhalt'] ?? '', 500 );
    if ( $inhalt === '' ) {
        return eb_social_fehler( 'ungueltig', 400, 'Bitte schreib 1 bis 500 Zeichen.' );
    }
    $ok = $wpdb->insert( $wpdb->prefix . 'eb_post_comments', array(
        'post_id'    => (int) $row['id'],
        'user_id'    => $ich,
        'inhalt'     => $inhalt,
        'created_at' => current_time( 'mysql', true ),
    ) );
    if ( ! $ok ) {
        return eb_social_fehler( 'fehler', 500, 'Der Kommentar konnte nicht gespeichert werden.' );
    }
    $k = array(
        'id' => (int) $wpdb->insert_id, 'user_id' => $ich, 'inhalt' => $inhalt,
        'created_at' => current_time( 'mysql', true ),
    );
    $z = eb_beitrag_zaehler_auffrischen( (int) $row['id'] );
    eb_beitrag_benachrichtigen( $row['user_id'], 'comment', 'Neuer Kommentar',
        eb_beitrag_wer() . ': ' . mb_substr( $inhalt, 0, 80 ), '/aktuelles', 'komm|' . $wpdb->insert_id );
    return new WP_REST_Response( array(
        'kommentar'  => eb_beitrag_kommentar_karte( $k, $ich, $row['user_id'] ),
        'kommentare' => $z['kommentare'],
    ), 201 );
}

function eb_beitrag_kommentar_loeschen( WP_REST_Request $request ) {
    global $wpdb;
    $ich = get_current_user_id();
    $row = eb_beitrag_laden( $request['id'] );
    if ( ! $row || ! eb_beitrag_darf_sehen( $row, $ich ) ) {
        return eb_beitrag_nicht_gefunden();
    }
    $tab = $wpdb->prefix . 'eb_post_comments';
    $k = $wpdb->get_row( $wpdb->prepare(
        "SELECT * FROM {$tab} WHERE id = %d AND post_id = %d", absint( $request['kid'] ), (int) $row['id']
    ), ARRAY_A );
    if ( ! $k ) {
        return eb_social_fehler( 'nicht_gefunden', 404, 'Kommentar nicht gefunden.' );
    }
    $darf = (int) $k['user_id'] === $ich || (int) $row['user_id'] === $ich || current_user_can( 'manage_options' );
    if ( ! $darf ) {
        return eb_social_fehler( 'nicht_erlaubt', 403, 'Diesen Kommentar kannst du nicht löschen.' );
    }
    $wpdb->delete( $tab, array( 'id' => (int) $k['id'] ), array( '%d' ) );
    $z = eb_beitrag_zaehler_auffrischen( (int) $row['id'] );
    return new WP_REST_Response( array( 'success' => true, 'kommentare' => $z['kommentare'] ), 200 );
}

/* ── Melden ─────────────────────────────────────────────────────────── */

function eb_beitrag_meldegruende() {
    return array(
        'spam'         => 'Spam oder Werbung',
        'unangemessen' => 'Unangemessene Inhalte',
        'belaestigung' => 'Belästigung oder Mobbing',
        'falsch'       => 'Falsche Informationen',
        'rechte'       => 'Urheber-, Marken- oder Persönlichkeitsrecht',
        'illegal'      => 'Sonstiger mutmaßlich rechtswidriger Inhalt',
        'anderes'      => 'Anderer Grund',
    );
}

function eb_beitrag_melden( WP_REST_Request $request ) {
    global $wpdb;
    $rl = eventboerse_check_rate_limit( 'content_report', 20, HOUR_IN_SECONDS );
    if ( is_wp_error( $rl ) ) {
        return $rl;
    }
    $ich = get_current_user_id();
    $row = eb_beitrag_laden( $request['id'] );
    if ( ! $row || ! eb_beitrag_darf_sehen( $row, $ich ) ) {
        return eb_beitrag_nicht_gefunden();
    }
    $d = (array) $request->get_json_params();
    $grund = sanitize_key( (string) ( $d['grund'] ?? '' ) );
    $gruende = eb_beitrag_meldegruende();
    if ( ! isset( $gruende[ $grund ] ) ) {
        return eb_social_fehler( 'ungueltig', 400, 'Bitte einen Meldegrund auswählen.' );
    }
    $erklaerung = mb_substr( trim( sanitize_textarea_field( (string) ( $d['erklaerung'] ?? '' ) ) ), 0, 4000 );
    $user = wp_get_current_user();
    $url  = home_url( '/aktuelles?beitrag=' . (int) $row['id'] );
    $ok = $wpdb->insert( $wpdb->prefix . 'eb_content_reports', array(
        'content_type'   => 'post',
        'content_id'     => (int) $row['id'],
        'content_url'    => $url,
        'reason'         => $grund,
        'explanation'    => $erklaerung !== '' ? $erklaerung : $gruende[ $grund ],
        'reporter_name'  => (string) $user->display_name,
        'reporter_email' => (string) $user->user_email,
        'good_faith'     => 1,
        'status'         => 'received',
        'created_at'     => current_time( 'mysql' ),
    ) );
    if ( ! $ok ) {
        return eb_social_fehler( 'fehler', 500, 'Die Meldung konnte nicht gespeichert werden.' );
    }
    $fall = 'EB-' . wp_date( 'Ymd' ) . '-' . str_pad( (string) $wpdb->insert_id, 6, '0', STR_PAD_LEFT );
    if ( function_exists( 'eb_ops_notify_address' ) ) {
        wp_mail(
            eb_ops_notify_address(),
            'Beitragsmeldung ' . $fall . ': ' . $gruende[ $grund ],
            '<h2>Beitragsmeldung ' . esc_html( $fall ) . '</h2>'
                . '<p><strong>Beitrag:</strong> #' . (int) $row['id'] . ' · <a href="' . esc_url( $url ) . '">' . esc_html( $url ) . '</a></p>'
                . '<p><strong>Text:</strong><br>' . nl2br( esc_html( mb_substr( $row['inhalt'], 0, 600 ) ) ) . '</p>'
                . '<p><strong>Grund:</strong> ' . esc_html( $gruende[ $grund ] ) . '</p>'
                . '<p><strong>Erklärung:</strong><br>' . nl2br( esc_html( $erklaerung ) ) . '</p>',
            array( 'Content-Type: text/html; charset=UTF-8' )
        );
    }
    return new WP_REST_Response( array( 'success' => true, 'fall' => $fall ), 201 );
}

/* ── Folgen ─────────────────────────────────────────────────────────── */

function eb_folgen_stand( $ziel, $ich ) {
    global $wpdb;
    $tab = $wpdb->prefix . 'eb_follows';
    $zahl = (int) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$tab} WHERE followed_id = %d", $ziel
    ) );
    $folgt = $ich ? (bool) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$tab} WHERE follower_id = %d AND followed_id = %d", $ich, $ziel
    ) ) : false;
    return array( 'folgt' => $folgt, 'folgende' => $zahl );
}

/** Gibt es das Konto, und darf $ich es sehen? Sonst „nicht gefunden". */
function eb_folgen_ziel( $id, $ich ) {
    $id = absint( $id );
    if ( ! $id || ! get_userdata( $id ) || in_array( $id, eb_beitrag_gesperrte_ids( $ich ), true ) ) {
        return 0;
    }
    return $id;
}

function eb_folgen_lesen( WP_REST_Request $request ) {
    $ich  = get_current_user_id();
    $ziel = eb_folgen_ziel( $request['id'], $ich );
    if ( ! $ziel ) {
        return eb_social_fehler( 'nicht_gefunden', 404, 'Konto nicht gefunden.' );
    }
    $antwort = new WP_REST_Response( eb_folgen_stand( $ziel, $ich ), 200 );
    $antwort->header( 'Cache-Control', 'no-store, private' );
    return $antwort;
}

function eb_folgen_umschalten( WP_REST_Request $request ) {
    global $wpdb;
    $rl = eventboerse_check_rate_limit( 'folgen', 120, HOUR_IN_SECONDS );
    if ( is_wp_error( $rl ) ) {
        return $rl;
    }
    $ich  = get_current_user_id();
    $ziel = eb_folgen_ziel( $request['id'], $ich );
    if ( ! $ziel ) {
        return eb_social_fehler( 'nicht_gefunden', 404, 'Konto nicht gefunden.' );
    }
    if ( $ziel === $ich ) {
        return eb_social_fehler( 'ungueltig', 400, 'Dir selbst kannst du nicht folgen.' );
    }
    $tab = $wpdb->prefix . 'eb_follows';
    if ( eb_folgen_stand( $ziel, $ich )['folgt'] ) {
        $wpdb->delete( $tab, array( 'follower_id' => $ich, 'followed_id' => $ziel ), array( '%d', '%d' ) );
    } else {
        $wpdb->query( $wpdb->prepare(
            "INSERT IGNORE INTO {$tab} (follower_id, followed_id, created_at) VALUES (%d, %d, %s)",
            $ich, $ziel, current_time( 'mysql', true )
        ) );
        eb_beitrag_benachrichtigen( $ziel, 'follow', 'Neuer Follower',
            eb_beitrag_wer() . ' folgt dir jetzt.', '/profil', 'folgt|' . $ziel . '|' . $ich );
    }
    return new WP_REST_Response( eb_folgen_stand( $ziel, $ich ), 200 );
}

/* ── Registrierung ──────────────────────────────────────────────────── */

function eb_beitrag_routen_registrieren() {
    $ns  = 'eventboerse/v1';
    $auf = 'is_user_logged_in';
    $id  = '/beitraege/(?P<id>\d+)';

    register_rest_route( $ns, '/beitraege', array(
        array( 'methods' => 'GET',  'callback' => 'eb_beitraege_liste', 'permission_callback' => '__return_true' ),
        array( 'methods' => 'POST', 'callback' => 'eb_beitrag_anlegen', 'permission_callback' => $auf ),
    ) );
    register_rest_route( $ns, $id, array(
        'methods' => 'DELETE', 'callback' => 'eb_beitrag_loeschen', 'permission_callback' => $auf,
    ) );
    register_rest_route( $ns, $id . '/like', array(
        'methods' => 'POST', 'callback' => 'eb_beitrag_like', 'permission_callback' => $auf,
    ) );
    register_rest_route( $ns, $id . '/kommentare', array(
        array( 'methods' => 'GET',  'callback' => 'eb_beitrag_kommentare',   'permission_callback' => '__return_true' ),
        array( 'methods' => 'POST', 'callback' => 'eb_beitrag_kommentieren', 'permission_callback' => $auf ),
    ) );
    register_rest_route( $ns, $id . '/kommentare/(?P<kid>\d+)', array(
        'methods' => 'DELETE', 'callback' => 'eb_beitrag_kommentar_loeschen', 'permission_callback' => $auf,
    ) );
    register_rest_route( $ns, $id . '/melden', array(
        'methods' => 'POST', 'callback' => 'eb_beitrag_melden', 'permission_callback' => $auf,
    ) );
    register_rest_route( $ns, '/folgen/(?P<id>\d+)', array(
        array( 'methods' => 'GET',  'callback' => 'eb_folgen_lesen',      'permission_callback' => '__return_true' ),
        array( 'methods' => 'POST', 'callback' => 'eb_folgen_umschalten', 'permission_callback' => $auf ),
    ) );
}
add_action( 'rest_api_init', 'eb_beitrag_routen_registrieren' );
// Konto gelöscht: Beiträge, Likes, Kommentare und Folgen mit (beitraege.php).
add_action( 'delete_user', 'eb_beitraege_konto_loeschen' );
