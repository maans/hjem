"""Build the two views of Akustisk's mixed-key scores from the existing parts."""
import re

# Preserve inline fields, decorations, annotations and comments as whole tokens.
TOKEN = re.compile(r'"[^"]*"|![^!]*!|\[[A-Z]:[^\]]*\]|%.*|\||([_^=]*)([a-gA-G][,\']*)')
GUITAR_ROOTS = {'E': 'Eb', 'A': 'Ab', 'B': 'Bb', 'Bb': 'A'}
SAX_ROOTS = {'F': 'Eb', 'Bb': 'Ab', 'C': 'Bb', 'B': 'A'}
ACCIDENTAL = {-1: '_', 0: '=', 1: '^'}
GLOBAL_CUE = re.compile(r'\[P:[^\]]+\]|"\^(?:Swing|Frit)[^"]*"')
GUITAR_CUE = re.compile(r'"\^(?:½ bend|slip)"')


def step_down(note):
    """Previous note name, accounting for the ABC octave boundary at C."""
    if note[0].upper() == 'C':
        octave = note.count("'") - note.count(',') + int(note[0].islower()) - 1
        return 'B' + ',' * -octave if octave <= 0 else 'b' + "'" * (octave - 1)
    return note[0].translate(str.maketrans('ABDEFGabdefg', 'GACDEFgacdef')) + note[1:]


def concert_line(line, sax=False):
    """Lower guitar E to Eb or written soprano F to Eb, tracking bar accidentals."""
    roots = SAX_ROOTS if sax else GUITAR_ROOTS
    before, after = {}, {}

    def lower(match):
        token = match.group()
        if token == '|':
            before.clear()
            after.clear()
        if token.startswith('"') and token[1] in 'ABCDEFG':
            return re.sub(r'(?<=["/])[A-G][b#]?', lambda root: roots[root.group()], token)
        acc, note = match.groups()
        if not note:
            return token
        if acc:
            before[note] = acc.count('^') - acc.count('_')
        letter = note[0].upper()
        if sax:
            # Descending a diatonic step from C or F moves only a semitone.
            target = before.get(note, -int(letter == 'B')) - int(letter in 'CF')
            note = step_down(note)
        else:
            target = before.get(note, int(letter in 'FCGD')) - 1
        # Prefer natural notes over Cb, Fb, Bbb and Ebb in these blues parts.
        if (target == -2 and note[0].upper() in 'BE') or (target == -1 and note[0].upper() in 'CF'):
            note, target = step_down(note), 0
        default = -int(note[0].upper() in 'BEA')
        mark = ACCIDENTAL[target] if after.get(note, default) != target or acc else ''
        after[note] = target
        return mark + note

    return TOKEN.sub(lower, line)


def combine(guitar_source, sax_source, concert=False):
    """Keep the original breaks, interleaving sax, guitar melody and guitar bass."""
    guitar = guitar_source.splitlines()
    sax = [line[7:] for line in sax_source.splitlines() if line.startswith('[V:mel]')]
    if 'K:E' not in guitar or 'K:F' not in sax_source.splitlines():
        raise ValueError('Expected guitar in E and written soprano in F')
    header = guitar[:guitar.index('%%score ( mel bass )')]
    header[3] = 'T:Klingende E♭ · Guitar uden capo' if concert else 'T:Sopransax i B♭ · F-dur   /   Guitar i E♭ · uden capo'
    sax_name = 'Sopransax' if concert else 'Sopransax i B♭'
    transpose = '' if concert else ' transpose=-2'
    lines = header + [
        '%%score sax ( mel bass )',
        f'V:sax name="{sax_name}" snm="Sax" clef=treble{transpose}',
        'V:mel name="Guitar" snm="Gtr." clef=treble-8 stem=up',
        'V:bass clef=treble-8 stem=down',
        'K:Eb',
        '%%MIDI program 24', '%%MIDI gchordoff']
    # Reset first to avoid courtesy naturals from Eb on the F staff.
    first_sax = ('' if concert else '[K:none][K:F]') + '[I:MIDI program 64]'
    line_no = 0
    for line in guitar[guitar.index('%%MIDI gchordoff') + 1:]:
        if line.startswith('[V:mel]'):
            if line_no >= len(sax) or sax[line_no].count('|') != line.count('|'):
                raise ValueError('The guitar and saxophone layouts do not match')
            part = GUITAR_CUE.sub('', sax[line_no])
            if concert:
                part = concert_line(part, sax=True)
            lines.append('[V:sax]' + (first_sax if not line_no else '') + part)
            # Show common rehearsal marks and tempo instructions once, above sax.
            line = GLOBAL_CUE.sub('', line)
            line_no += 1
        if line.startswith('[V:'):
            line = concert_line(line)
            if line_no == 1:
                if line.startswith('[V:mel]'):
                    # ABCJS otherwise inherits the soprano program on this staff.
                    lines.extend(['V:mel', '%%MIDI program 24'])
                else:
                    line = line.replace(']', '][I:MIDI program 24]', 1)
        lines.append(line)
    if line_no != len(sax):
        raise ValueError('The guitar and saxophone layouts do not match')
    return '\n'.join(lines) + '\n'
