# The DJ mixer's loops

The DJ booth's tracks (client/src/clubMusic.ts) are made of these too.

Every loop here is from Freesound, by josefpres, released under
[CC0 1.0 Universal (public domain)](https://creativecommons.org/publicdomain/zero/1.0/): free to use, change and share,
with no attribution required (credited here anyway). All are 120 beats a minute and in the key of A minor, so they
mix: the basses play A, C and E (the notes of the A minor chord), and the melodies are two A minor arpeggios and one
of C major (melody-pulse), from the key of C major: A minor's relative major, with the same notes.

Each file was cut from the source's preview to a whole number of bars (the beats from bar 3 of their long loops),
made one channel, levelled, and saved as 96 kbit/s MP3 with 0.1 s of the loop's end before it and of its start after
it: the mixer loops the part between (`client/src/djMixAudio.ts`), so the MP3's own padding never makes a gap.

| File | Row | Source | Licence |
| --- | --- | --- | --- |
| beat-steady.mp3 | Beat | [8 bit game loop 009 only drums long 120 bpm](https://freesound.org/people/josefpres/sounds/657558/) | CC0 1.0 |
| beat-skip.mp3 | Beat | [8 bit game loop 010 only drums long 120 bpm](https://freesound.org/people/josefpres/sounds/657641/) | CC0 1.0 |
| beat-busy.mp3 | Beat | [8 bit game loop 014 only drums long 120 bpm](https://freesound.org/people/josefpres/sounds/659023/) | CC0 1.0 |
| bass-a.mp3 | Bass | [8 bit bass figure 001 120 bpm note 22 A](https://freesound.org/people/josefpres/sounds/659719/) | CC0 1.0 |
| bass-c.mp3 | Bass | [8 bit bass figure 001 120 bpm note 13 C](https://freesound.org/people/josefpres/sounds/659722/) | CC0 1.0 |
| bass-e.mp3 | Bass | [8 bit bass figure 001 120 bpm note 17 E](https://freesound.org/people/josefpres/sounds/659726/) | CC0 1.0 |
| melody-square.mp3 | Melody | [8 bit arpeggio 001 minor 120 bpm square 034 A3](https://freesound.org/people/josefpres/sounds/660674/) | CC0 1.0 |
| melody-pulse.mp3 | Melody | [8 bit arpeggio 001 major 120 bpm pulse1 037 C4](https://freesound.org/people/josefpres/sounds/663442/) | CC0 1.0 |
| melody-triangle.mp3 | Melody | [8 bit arpeggio 001 minor 120 bpm triangle 034 A3](https://freesound.org/people/josefpres/sounds/661584/) | CC0 1.0 |
