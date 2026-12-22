/**
 * Lampa: автопропуск заставок в сериалах.
 * Таймкоды: skipdb.tv, запасной источник theintrodb.org.
 * Работает во встроенном плеере. Выключается в плеере: Настройки > Сегменты > Интро и другое.
 */
(function () {
    'use strict';

    if (window.plugin_skip_intro) return;
    window.plugin_skip_intro = true;

    var MAX_INTRO = 120; // длиннее не бывает: это ошибка разметки, пропуск съел бы часть серии
    var MAX_DRIFT = 60;  // насколько длина файла может отличаться от размеченного релиза, сек

    var current = null; // {play, intro, done}

    function log(text) {
        console.log('SkipIntro', text);
    }

    function request(url, success, error) {
        var network = new Lampa.Reguest();

        network.timeout(10000);
        network.silent(url, success, error);
    }

    // Номер серии: из данных плеера, иначе из названия ("S01E05", "S1 / Серия 5")
    function episodeOf(play) {
        if (play.season && play.episode) return {season: parseInt(play.season), episode: parseInt(play.episode)};

        var match = /\bS(\d{1,2})\D{1,12}(\d{1,3})\b/i.exec((play.title || '') + ' ' + (play.path || ''));

        return match ? {season: parseInt(match[1]), episode: parseInt(match[2])} : null;
    }

    function makeIntro(segment) {
        if (!segment || !segment.end_ms) return null;

        var start = (segment.start_ms || 0) / 1000;
        var end = segment.end_ms / 1000;

        return end > start && end - start <= MAX_INTRO ? {start: start, end: end} : null;
    }

    function fromSkipDb(imdb, ep, duration, done) {
        var url = 'https://api.skipdb.tv/api/segments?type=intro&imdb_id=' + imdb + '&season=' + ep.season + '&episode=' + ep.episode;

        if (duration) url += '&duration=' + Math.round(duration);

        request(url, function (json) {
            var segment = json && json.segments && json.segments.intro;

            if (segment && segment.match == 'out-of-range' && Math.abs(segment.offset_ms) > MAX_DRIFT * 1000) {
                log('другой монтаж, разница ' + Math.round(segment.offset_ms / 1000) + ' сек, не пропускаю');

                return done(null, true);
            }

            done(makeIntro(segment));
        }, function () {
            done(null);
        });
    }

    function fromIntroDb(tmdb, ep, done) {
        request('https://api.theintrodb.org/v4/media?tmdb_id=' + tmdb + '&season=' + ep.season + '&episode=' + ep.episode, function (json) {
            done(makeIntro(json && json.intro && json.intro[0]));
        }, function () {
            done(null);
        });
    }

    function findIntro(card, ep, duration, done) {
        var is_tmdb = !card.source || card.source == 'tmdb' || card.source == 'cub';

        function fallback() {
            if (is_tmdb) fromIntroDb(card.id, ep, done);
            else done(null);
        }

        function byImdb(imdb) {
            if (!imdb) return fallback();

            fromSkipDb(imdb, ep, duration, function (intro, stop) {
                if (intro || stop) done(intro);
                else fallback();
            });
        }

        if (card.imdb_id || !is_tmdb) byImdb(card.imdb_id);
        else Lampa.Api.sources.tmdb.external_imdb_id({type: 'tv', id: card.id}, byImdb);
    }

    function onLoaded(e) {
        var play = Lampa.Player.playdata();

        // Смена качества снова шлёт loadeddata для той же серии
        if (!play || play.iptv || (current && current.play === play)) return;

        // Источник сам прислал сегменты, их пропустит Lampa
        if (play.segments && play.segments.skip && play.segments.skip.length) return;

        var card = play.card || (Lampa.Activity.active() || {}).movie;
        var ep = episodeOf(play);

        if (!card || !(card.original_name || card.number_of_seasons) || !ep) return log('не сериал или неизвестен номер серии');

        var state = current = {play: play, intro: null, done: false};

        findIntro(card, ep, isFinite(e.duration) ? e.duration : 0, function (intro) {
            state.intro = intro;

            log('S' + ep.season + 'E' + ep.episode + ': ' + (intro ? intro.start + '-' + intro.end + ' сек' : 'заставка не найдена'));
        });
    }

    function onTime(e) {
        if (!current || !current.intro || current.done) return;
        if (e.current < current.intro.start || e.current >= current.intro.end - 1) return;
        if (Lampa.Storage.get('player_segments_skip', 'auto') != 'auto') return;

        // Один раз за серию: если перемотать назад, заставка проиграется
        current.done = true;

        Lampa.PlayerVideo.video().currentTime = current.intro.end;
        Lampa.Noty.show('Заставка пропущена');
    }

    function start() {
        Lampa.PlayerVideo.listener.follow('loadeddata', onLoaded);
        Lampa.PlayerVideo.listener.follow('timeupdate', onTime);
        Lampa.Player.listener.follow('destroy', function () {
            current = null;
        });
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) {
        if (e.type == 'ready') start();
    });
})();
