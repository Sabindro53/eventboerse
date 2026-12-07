<?php
/**
 * Beiträge im Feed — auf dem Server, damit andere sie sehen.
 *
 * Bis hierhin lagen Beiträge, Likes und Kommentare nur im localStorage des
 * Browsers, der sie geschrieben hatte. Ein Feed, den nur der Verfasser
 * sieht, ist ein Tagebuch. Diese Datei hält die Tabellen und die Regeln,
 * `beitraege-routen.php` die Türen.
 *
 * Regeln:
 *
 * · BILDER NUR AUS DEM EIGENEN UPLOAD. Der Client schickt die Kennung eines
 *   Anhangs, nie eine Adresse. Der Server prüft `_eb_owner_id` und setzt
 *   die Adresse selbst — sonst wäre ein Beitrag ein Werkzeug, fremde Bilder
 *   oder Zählpixel in jeden Feed zu hängen.
 *
 * · ZÄHLER WERDEN GEZÄHLT, NICHT GERECHNET. Likes und Kommentare stehen in
 *   eigenen Zeilen; die Zahl am Beitrag ist ein `COUNT(*)` danach. Zwei
 *   gleichzeitige Likes ergeben dann zwei, nicht einen.
 *
 * · SPERREN GELTEN AUCH HIER. Wer jemanden blockiert hat (eb_friendships,
 *   status 'blocked'), sieht dessen Beiträge nicht und kann sie nicht
 *   kommentieren — und umgekehrt.
 *
 * · ZEIT IN UTC. Gespeichert wird `current_time( 'mysql', true )`,
 *   ausgeliefert ISO mit „Z". Die Serverzeit der Datenbank ist keine Quelle.
 *
 * @package Eventboerse
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

/** Die Beitragsarten, die der Feed kennt. Alles andere wird abgelehnt. */
function eb_beitrag_typen() {
    return array( 'suche-dienstleister', 'suche-events', 'ankuendigung', 'met', 'event', 'service' );
}

/** Grenzen pro Konto und Stunde. */
function eb_beitrag_grenzen() {
    return array(
        'beitraege'  => 10,
        'kommentare' => 60,
    );
}

/**
 * Die Tabellen. Kein Semikolon in Kommentaren des SQL — dbDelta() trennt
 * an jedem.
 */
function eb_beitrag_tabellen_sql() {
    global $wpdb;
    $charset = $wpdb->get_charset_collate();

    $posts = "CREATE TABLE {$wpdb->prefix}eb_posts (
        id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
        user_id bigint(20) unsigned NOT NULL,
        typ varchar(30) NOT NULL DEFAULT 'ankuendigung',
        inhalt text NOT NULL,
        bild_id bigint(20) unsigned NOT NULL DEFAULT 0,
        titel varchar(160) NOT NULL DEFAULT '',
        kategorie varchar(60) NOT NULL DEFAULT '',
        ort varchar(160) NOT NULL DEFAULT '',
        datum date DEFAULT NULL,
        budget varchar(30) NOT NULL DEFAULT '',
        anlass varchar(160) NOT NULL DEFAULT '',
        status varchar(20) NOT NULL DEFAULT 'sichtbar',
        likes int(10) unsigned NOT NULL DEFAULT 0,
        kommentare int(10) unsigned NOT NULL DEFAULT 0,
        created_at datetime NOT NULL,
        PRIMARY KEY  (id),
        KEY idx_status (status, id),
        KEY idx_user (user_id, id)
    ) $charset;";

    $likes = "CREATE TABLE {$wpdb->prefix}eb_post_likes (
        post_id bigint(20) unsigned NOT NULL,
        user_id bigint(20) unsigned NOT NULL,
        created_at datetime NOT NULL,
        PRIMARY KEY  (post_id, user_id),
        KEY idx_user (user_id)
    ) $charset;";

    $kommentare = "CREATE TABLE {$wpdb->prefix}eb_post_comments (
        id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
        post_id bigint(20) unsigned NOT NULL,
        user_id bigint(20) unsigned NOT NULL,
        inhalt varchar(1000) NOT NULL DEFAULT '',
        created_at datetime NOT NULL,
        PRIMARY KEY  (id),
        KEY idx_post (post_id, id),
        KEY idx_user (user_id)
    ) $charset;";

    // Folgen: eine Richtung, ohne Zustimmung — anders als Freundschaft.
    // Wer folgt, sieht nichts, was nicht ohnehin öffentlich ist.
    $folgen = "CREATE TABLE {$wpdb->prefix}eb_follows (
        follower_id bigint(20) unsigned NOT NULL,
        followed_id bigint(20) unsigned NOT NULL,
        created_at datetime NOT NULL,
        PRIMARY KEY  (follower_id, followed_id),
        KEY idx_followed (followed_id)
    ) $charset;";

    return array( $posts, $likes, $kommentare, $folgen );
}

/** UTC-Zeit aus der Datenbank als ISO-Zeichenkette. */
function eb_beitrag_iso( $mysql ) {
    $ts = strtotime( (string) $mysql . ' UTC' );
    return $ts ? gmdate( 'Y-m-d\TH:i:s\Z', $ts ) : null;
}

/**
 * Die Kennungen, mit denen $user_id in einer Sperre steht — in beide
 * Richtungen. Leer für Gäste.
 */
function eb_beitrag_gesperrte_ids( $user_id ) {
    global $wpdb;
    $user_id = absint( $user_id );
    if ( ! $user_id ) {
        return array();
    }
    $rows = $wpdb->get_results( $wpdb->prepare(
        "SELECT user_low, user_high FROM {$wpdb->prefix}eb_friendships
         WHERE status = 'blocked' AND ( user_low = %d OR user_high = %d )",
        $user_id, $user_id
    ), ARRAY_A );
    $ids = array();
    foreach ( (array) $rows as $r ) {
        $ids[] = ( (int) $r['user_low'] === $user_id ) ? (int) $r['user_high'] : (int) $r['user_low'];
    }
    return $ids;
}

/** Ist das Bild ein Anhang, den $user_id selbst hochgeladen hat? */
function eb_beitrag_bild_gehoert( $bild_id, $user_id ) {
    $bild_id = absint( $bild_id );
    if ( ! $bild_id ) {
        return false;
    }
    $post = get_post( $bild_id );
    if ( ! $post || $post->post_type !== 'attachment' ) {
        return false;
    }
    return (int) get_post_meta( $bild_id, '_eb_owner_id', true ) === (int) $user_id;
}

/** Wie viele Zeilen hat $user_id in der letzten Stunde in $tabelle angelegt? */
function eb_beitrag_letzte_stunde( $tabelle, $user_id ) {
    global $wpdb;
    $seit = gmdate( 'Y-m-d H:i:s', time() - HOUR_IN_SECONDS );
    return (int) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$wpdb->prefix}{$tabelle} WHERE user_id = %d AND created_at > %s",
        absint( $user_id ), $seit
    ) );
}

/** Ein Beitrag als Antwort — nur, was eine Karte im Feed braucht. */
function eb_beitrag_karte( $row, $betrachter_id = 0, $geliked = false ) {
    $autor = eb_person_karte( (int) $row['user_id'] );
    if ( ! $autor ) {
        return null;
    }
    $bild = '';
    if ( ! empty( $row['bild_id'] ) ) {
        $bild = (string) wp_get_attachment_url( (int) $row['bild_id'] );
    }
    return array(
        'id'         => (int) $row['id'],
        'typ'        => (string) $row['typ'],
        'inhalt'     => (string) $row['inhalt'],
        'bild'       => $bild,
        'titel'      => (string) $row['titel'],
        'kategorie'  => (string) $row['kategorie'],
        'ort'        => (string) $row['ort'],
        'datum'      => $row['datum'] ? (string) $row['datum'] : '',
        'budget'     => (string) $row['budget'],
        'anlass'     => (string) $row['anlass'],
        'likes'      => (int) $row['likes'],
        'kommentare' => (int) $row['kommentare'],
        'zeit'       => eb_beitrag_iso( $row['created_at'] ),
        'autor'      => $autor,
        'geliked'    => (bool) $geliked,
        'eigener'    => $betrachter_id && (int) $row['user_id'] === (int) $betrachter_id,
    );
}

/** Einen sichtbaren Beitrag laden, oder null. */
function eb_beitrag_laden( $id ) {
    global $wpdb;
    $row = $wpdb->get_row( $wpdb->prepare(
        "SELECT * FROM {$wpdb->prefix}eb_posts WHERE id = %d AND status = 'sichtbar'",
        absint( $id )
    ), ARRAY_A );
    return $row ?: null;
}

/** Darf $user_id diesen Beitrag sehen? Gesperrt heißt: nein, ohne Grund. */
function eb_beitrag_darf_sehen( $row, $user_id ) {
    if ( ! $row ) {
        return false;
    }
    if ( ! $user_id ) {
        return true;
    }
    return ! in_array( (int) $row['user_id'], eb_beitrag_gesperrte_ids( $user_id ), true );
}

/** Zähler neu auszählen. */
function eb_beitrag_zaehler_auffrischen( $post_id ) {
    global $wpdb;
    $post_id = absint( $post_id );
    $likes = (int) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$wpdb->prefix}eb_post_likes WHERE post_id = %d", $post_id
    ) );
    $kommentare = (int) $wpdb->get_var( $wpdb->prepare(
        "SELECT COUNT(*) FROM {$wpdb->prefix}eb_post_comments WHERE post_id = %d", $post_id
    ) );
    $wpdb->update( $wpdb->prefix . 'eb_posts',
        array( 'likes' => $likes, 'kommentare' => $kommentare ),
        array( 'id' => $post_id ), array( '%d', '%d' ), array( '%d' ) );
    return array( 'likes' => $likes, 'kommentare' => $kommentare );
}

/**
 * Konto gelöscht → seine Beiträge, Likes und Kommentare auch. Die Zähler
 * der Beiträge, die er geliked oder kommentiert hatte, werden neu gezählt.
 */
function eb_beitraege_konto_loeschen( $user_id ) {
    global $wpdb;
    $user_id = absint( $user_id );
    if ( ! $user_id ) {
        return;
    }
    $p = $wpdb->prefix;
    $betroffen = array_unique( array_merge(
        (array) $wpdb->get_col( $wpdb->prepare( "SELECT post_id FROM {$p}eb_post_likes WHERE user_id = %d", $user_id ) ),
        (array) $wpdb->get_col( $wpdb->prepare( "SELECT post_id FROM {$p}eb_post_comments WHERE user_id = %d", $user_id ) )
    ) );
    $eigene = (array) $wpdb->get_col( $wpdb->prepare( "SELECT id FROM {$p}eb_posts WHERE user_id = %d", $user_id ) );
    foreach ( $eigene as $pid ) {
        eb_beitrag_entfernen( (int) $pid );
    }
    $wpdb->delete( $p . 'eb_post_likes', array( 'user_id' => $user_id ), array( '%d' ) );
    $wpdb->delete( $p . 'eb_post_comments', array( 'user_id' => $user_id ), array( '%d' ) );
    $wpdb->delete( $p . 'eb_follows', array( 'follower_id' => $user_id ), array( '%d' ) );
    $wpdb->delete( $p . 'eb_follows', array( 'followed_id' => $user_id ), array( '%d' ) );
    foreach ( $betroffen as $pid ) {
        if ( ! in_array( $pid, $eigene, false ) ) {
            eb_beitrag_zaehler_auffrischen( (int) $pid );
        }
    }
}
// Der Haken steht in beitraege-routen.php: diese Datei bleibt ohne
// WordPress ladbar (die Migrationsprobe in radar.spec.js bindet sie ein).

/** Einen Beitrag mit allem, was an ihm hängt, endgültig entfernen. */
function eb_beitrag_entfernen( $post_id ) {
    global $wpdb;
    $post_id = absint( $post_id );
    $p = $wpdb->prefix;
    $wpdb->delete( $p . 'eb_post_likes', array( 'post_id' => $post_id ), array( '%d' ) );
    $wpdb->delete( $p . 'eb_post_comments', array( 'post_id' => $post_id ), array( '%d' ) );
    $wpdb->delete( $p . 'eb_posts', array( 'id' => $post_id ), array( '%d' ) );
}
