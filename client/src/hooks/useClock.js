import { useEffect, useState } from 'react';

function minuteBucket(date) {
    return Math.floor(date.getTime() / 60000);
}

export function useClock() {
    const [now, setNow] = useState(function () {
        return new Date();
    });

    useEffect(function () {
        let timer;

        function scheduleNext(current) {
            clearTimeout(timer);
            timer = setTimeout(tick, 60000 - (current.getTime() % 60000));
        }

        function tick() {
            const current = new Date();
            setNow(function (prev) {
                return minuteBucket(current) !== minuteBucket(prev)
                    ? current
                    : prev;
            });
            scheduleNext(current);
        }

        function handleVisibilityChange() {
            if (document.visibilityState === 'hidden') {
                return;
            }
            tick();
        }

        scheduleNext(new Date());
        window.addEventListener('focus', tick);
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return function () {
            clearTimeout(timer);
            window.removeEventListener('focus', tick);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, []);

    return now;
}
