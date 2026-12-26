namespace Pspsps.Domain.Surf;

// One frame of the wave: the order of each part follows client/src/surf.ts line for line.
public sealed partial class SurfRide
{
    private static readonly int[] BoardHalf = [4500, 800];
    private static readonly int[] IceHalf = [4000, 2000];
    private static readonly int[] SharkHalf = [9000, 3000];

    private readonly bool[] _done = [false, false, false, false];
    private readonly bool[] _wavesDone = [false, false, false, false];
    private readonly Ice[] _ice = [new(), new()];

    private int _px = 48000;
    private int _py;
    private int _waterY = 24000;
    private int _baseOffset;
    private int _waveX = -140000;
    private int _waveXLimit = -200000;
    private int _vx;
    private int _vy;
    private int _xm;
    private int _ym;
    private int _lastPy;
    private int _rotation;
    private int _flipSpeed;
    private int _flipDegree;
    private int _angle;
    private int _flipsMade;

    private bool _onWater;
    private bool _jumped = true;
    private bool _falling;
    private bool _grinding;
    private bool _didGrind;
    private bool _wipeout;
    private bool _stabilizing;
    private bool _leanBack;
    private int _balance = 200;
    private int _balanceCount = 2;

    private int _holdPoints;
    private int _holdCount;
    private int _grindPoints;
    private int _grindCount = 1;
    private int _grindDefault = 1;
    private int _tubePoints;
    private int _tubeCount = 10;
    private int _tubeDefault = 10;
    private bool _inTube;
    private int _risk;

    private int _backTest = 1;
    private int _frontTest = 1;

    private int _challenge;
    private int _challengeGoal;
    private int _waveSpeed = 4;
    private int _defaultWaveSpeed = 4;
    private bool _waveEnding;
    private bool _waveOver;
    private int _drain = 1000;
    private Camera _camera = Camera.Fixed;
    private Tally _tally = new();

    private int _ripplesX;
    private int _ripplesY;
    private bool _iceWarning;
    private int _sharkX = -300000;
    private int _sharkCount;
    private int _sharkSpeed = 200;

    private enum Camera
    {
        Fixed,
        Slide,
        Free,
    }

    /// <summary>Whether the shark is in the water (survival, until it has gone by).</summary>
    public bool SharkOn { get; private set; }

    private int MouseX => _input.X * 100;

    private int MouseY => _input.Y * 100;

    private bool Holding => (_input.Buttons & Hold) != 0;

    private bool Gameplay => Phase is SurfPhase.Riding or SurfPhase.Wipeout;

    // Whether the curl is more than <px> pixels behind the cat.
    private bool Ahead(int px) => _waveX < (-px * 100) + _px - 48000;

    private void Frame()
    {
        if (Gameplay)
        {
            ChallengeTick();
        }

        if (Phase is SurfPhase.Over or SurfPhase.Judges)
        {
            return;
        }

        Contact();
        if (_onWater && !_wipeout)
        {
            Steer();
        }

        if (Gameplay)
        {
            Tricks();
            Animate();
            CountTricks();
        }

        Move();
        Surface();
        TubeTick();
        Risky();
        BalanceTick();
        if (_vx < 2000 && !_wipeout)
        {
            _vx = 2000;
        }

        // Caught by the curl.
        if (_waveX > 10000 && !_wipeout)
        {
            _balance = 0;
            _wipeout = true;
        }

        if (_wipeout && Phase == SurfPhase.Riding)
        {
            StartWipeout();
        }

        if (Mode == SurfMode.Survival)
        {
            IceTick();
        }

        _canTrick = _onWater && Gameplay;
    }

    // ---- the wave's schedule ----

    private void ChallengeTick()
    {
        if (Mode == SurfMode.Competition)
        {
            CompetitionTick();
        }
        else if (Mode == SurfMode.Survival)
        {
            SurvivalTick();
        }
        else if (!_wipeout)
        {
            if (_done[0])
            {
                WaveEnds();
            }
            else
            {
                FreestyleTick();
            }
        }
    }

    private void FreestyleTick()
    {
        if (_challenge < 3000)
        {
            _challenge++;
            return;
        }

        _defaultWaveSpeed = 5;
        _waveSpeed = 5;
        _challenge = 900;
        _done[0] = true;
    }

    private void CompetitionTick()
    {
        if (_wipeout)
        {
            return;
        }

        var wave = Wave - 1;
        if (_done[wave])
        {
            WaveEnds();
            return;
        }

        foreach (var (until, speed) in SurfTables.CompetitionWaves[wave])
        {
            if (_challenge < until)
            {
                _challenge++;
                if (speed > 0)
                {
                    _waveSpeed = speed;
                }

                return;
            }
        }

        if (wave < 2)
        {
            _defaultWaveSpeed = wave + 5;
        }

        _waveSpeed = _defaultWaveSpeed;
        _challenge = 0;
        _done[wave] = true;
    }

    private void SurvivalTick()
    {
        if (_done[3])
        {
            if (!_wipeout)
            {
                WaveEnds();
            }
        }
        else if (_done[2])
        {
            if (SharkOn)
            {
                SharkTick();
            }
            else if (!_wipeout)
            {
                _waveSpeed = _defaultWaveSpeed;
                _done[3] = true;
            }
        }
        else if (!_wipeout)
        {
            SurvivalStretch();
        }

        Distance = Math.Max(Distance, _challenge);
    }

    private void SurvivalStretch()
    {
        var part = _done[1] ? 2 : _done[0] ? 1 : 0;
        var row = SurfTables.SurvivalParts[part].FirstOrDefault(r => _challenge < r.Until);
        if (row.Until > 0)
        {
            if (row.Speed > 0)
            {
                _waveSpeed = row.Speed;
            }

            if (row.Counts)
            {
                _challenge++;
            }

            Act(row.Act);
        }
        else
        {
            (_defaultWaveSpeed, _waveSpeed) = part switch { 0 => (5, 5), 1 => (7, 7), _ => (4, 4) };
            _done[part] = true;
            if (part == 2)
            {
                _sharkCount = 0;
            }
        }

        if (_inTube)
        {
            _waveSpeed -= 1;
        }
    }

    private void Act(int act)
    {
        var first = _ice[0];
        var second = _ice[1];
        switch (act)
        {
            case 0:
                return;
            case SurfTables.Start:
                first.State = 0;
                second.State = 0;
                break;
            case SurfTables.Slide:
                _camera = Camera.Slide;
                break;
            case SurfTables.IceWarned:
                first.State = 1;
                _iceWarning = true;
                break;
            case SurfTables.IceOn:
                first.State = 1;
                _iceWarning = false;
                break;
            case SurfTables.IceOff:
                first.State = 0;
                break;
            case SurfTables.Warn:
                _iceWarning = true;
                break;
            case SurfTables.SecondOn:
                second.State = 1;
                break;
            case SurfTables.SecondOff:
                second.State = 0;
                break;
            case SurfTables.IceIfOff:
                first.State = first.State == 0 ? 1 : first.State;
                break;
            case SurfTables.SecondIfOff:
                second.State = second.State == 0 ? 1 : second.State;
                break;
            default:
                _challengeGoal = act;
                break;
        }
    }

    private void WaveEnds()
    {
        if (_challenge < 1000)
        {
            _challenge++;
        }
        else
        {
            _waveEnding = true;
        }

        if (_waveOver || _wipeout || !_waveEnding || !Gameplay)
        {
            return;
        }

        _waterY += 200;
        _waveSpeed -= 1;
        _baseOffset -= 200;
        _waveXLimit = -800000;
        if (_grinding || _onWater)
        {
            _py += 200;
        }

        if (_drain > 400)
        {
            _drain -= 4;
            return;
        }

        _waveOver = true;
        if (Mode == SurfMode.Competition)
        {
            var wave = Wave - 1;
            _wavesDone[wave] = true;
            foreach (var judge in Judges.Skip(wave * 3).Take(3))
            {
                _scores.Add(JudgeScore(judge));
            }

            Phase = SurfPhase.Judges;
            PhaseFrame = 0;
            Lives += 1;
            _waveOver = false;
        }
        else
        {
            if (Mode == SurfMode.Survival)
            {
                Completed = true;
            }

            End();
        }
    }

    private void BetweenWaves()
    {
        if (PhaseFrame == JudgesFrames)
        {
            _tally = new Tally();
        }

        if (PhaseFrame < JudgesFrames || !_pressedGoOn)
        {
            return;
        }

        if (_wavesDone[2])
        {
            End();
        }
        else
        {
            Respawn();
        }
    }

    private void End()
    {
        Phase = SurfPhase.Over;
        PhaseFrame = 0;
    }

    private void StartWipeout()
    {
        _rotation = 0;
        Phase = SurfPhase.Wipeout;
        PhaseFrame = 0;
    }

    private void WipingOut()
    {
        if (PhaseFrame == WipeoutEndingAt && _waveEnding)
        {
            if (Lives > 1)
            {
                ToRespawn();
            }
            else
            {
                End();
            }
        }
        else if (PhaseFrame == WipeoutLastBoardAt && Lives <= 1)
        {
            End();
        }
        else if (PhaseFrame >= WipeoutFrames && Lives > 1)
        {
            ToRespawn();
        }
    }

    private void ToRespawn()
    {
        Phase = SurfPhase.Respawn;
        PhaseFrame = 0;
    }

    // Back on the wave after a wipeout (or for the next wave): a board less, from the stretch's checkpoint.
    private void Respawn()
    {
        if (Lives > 0)
        {
            Lives -= 1;
        }

        Phase = SurfPhase.Riding;
        PhaseFrame = 0;
        PlaceCat();
        ResetTricks();
        _camera = Camera.Fixed;
        Checkpoint();
        if (SharkOn)
        {
            _sharkX = -300000;
        }

        _waveSpeed = _defaultWaveSpeed;
        _lastPy = _py;
    }

    private void PlaceCat()
    {
        _onWater = false;
        _px = 48000;
        _py = 0;
        _waterY = 24000;
        _baseOffset = 0;
        _waveX = -140000;
        _waveXLimit = -200000;
        _vx = 0;
        _vy = 0;
        _xm = 0;
        _ym = 0;
        _rotation = 0;
        _falling = false;
        _wipeout = false;
        _jumped = true;
        _stabilizing = false;
        _leanBack = false;
        _balance = 200;
        _balanceCount = 2;
        _waveEnding = false;
        _drain = 1000;
    }

    private void ResetTricks()
    {
        _flipSpeed = 0;
        _flipDegree = 0;
        _flipsMade = 0;
        _backTest = 0;
        _frontTest = 0;
        _doingTrick = false;
        _doingAdvanced = false;
        _trickType = "none";
        _trickFrame = 0;
        _lastTrick = "none";
        _risk = 0;
        _grinding = false;
        _didGrind = false;
        _grindPoints = 0;
        _holdPoints = 0;
        _grindCount = 1;
        _grindDefault = 1;
        _inTube = false;
        _tubePoints = 0;
        _tubeCount = 10;
        _tubeDefault = 10;
    }

    private void Checkpoint()
    {
        var c = _challenge;
        if (Mode == SurfMode.Competition)
        {
            var wave = Wave - 1;
            var back = _done[wave] ? 900 : wave == 0 ? 1000 : 1400;
            _challenge = c > back ? back : 0;
        }
        else if (Mode == SurfMode.Survival)
        {
            SurvivalCheckpoint(c);
        }
        else if (_done[0])
        {
            _challenge = 900;
        }
    }

    private void SurvivalCheckpoint(int c)
    {
        _camera = Camera.Free;
        _ripplesY = 0;
        foreach (var ice in _ice)
        {
            ice.State = 0;
        }

        if (_done[2])
        {
            _challenge = 10000;
        }
        else if (_done[1])
        {
            _challenge = c > 6999 ? 7000 : 5900;
        }
        else if (_done[0])
        {
            if (c > 4500)
            {
                _challenge = 4501;
            }
            else if (c > 3100)
            {
                _challenge = 3101;
                _ice[0].State = 1;
                _iceWarning = false;
            }
            else
            {
                _challenge = 2100;
            }
        }
        else
        {
            _challenge = c > 1000 ? 1001 : 0;
        }
    }

    // ---- touching the water, steering, moving ----

    private void Contact()
    {
        var depth = _py - _waterY;
        if (depth >= 0 && Holding && _jumped && Math.Abs(_rotation) < 8000 && GrindRoom() && _balance == 200 && !_waveEnding)
        {
            Grind();
        }
        else if (_grinding)
        {
            EndGrind();
        }
        else if (depth >= 1000)
        {
            _onWater = true;
            _grinding = false;
        }
        else
        {
            InTheAir();
        }
    }

    private bool GrindRoom() => _waveX < -120000 + _px - 48000 - ((_waveSpeed - 4) * 1000);

    private void Steer()
    {
        if (_grinding)
        {
            return;
        }

        var dy = MouseY - _py;
        var dx = MouseX - _px;
        if (_py > MouseY && _px > MouseX)
        {
            _xm = (dy + dx) / 200;
        }

        if (_py < MouseY)
        {
            _ym = dy / 100;
            _xm = (dy + dx) / 200;
        }
        else if (_py > MouseY)
        {
            _ym = dy / 100;
        }

        if (_px < MouseX)
        {
            _leanBack = false;
        }
        else if (_px > MouseX)
        {
            _leanBack = true;
        }
    }

    private void Move()
    {
        if (!_onWater && !_grinding)
        {
            _vy += 100;
            _ym = 0;
            _xm = 0;
        }

        Friction();
        if (_wipeout)
        {
            _ym = 0;
            _xm = 0;
            if (RoundDiv(_vx, 100) == 0)
            {
                _vx = 0;
            }
            else if (_vx > 0)
            {
                _vx -= 100;
            }
        }
        else
        {
            _vy += _ym;
            _vx += _xm;
        }

        _ripplesX -= _vx;
        if (Gameplay && !_wipeout)
        {
            Follow();
        }

        Climb();
        _waveX += (_waveSpeed * 100) + (_tubePoints / 10);
        if (_wipeout)
        {
            _waveX += 10000 - _vx;
        }
        else
        {
            PullAhead();
        }

        _lastPy = _py;
        if (_waveX < _waveXLimit)
        {
            _waveX = _waveXLimit;
        }

        if (_py > 48000)
        {
            _py = 47900;
        }
        else if (_py < 0)
        {
            _py = 100;
        }
    }

    private void Friction()
    {
        if (_vy > 3000)
        {
            _vy = _vy * 9 / 10;
        }
        else if (_vy > 0)
        {
            _vy -= 50;
        }
        else if (_vy < 0)
        {
            _vy += 50;
        }

        if (_vx > 4000)
        {
            _vx = _vx * 9 / 10;
        }
        else if (_vx > 0)
        {
            _vx -= 50;
        }
        else if (_vx < -4000)
        {
            _vx = _vx * 9 / 10;
        }
        else if (_vx < 0)
        {
            _vx += 50;
        }

        _vy = Math.Max(_vy, -5200);
        _vx = Math.Min(_vx, 5200);
    }

    private void Follow()
    {
        if (_camera == Camera.Fixed)
        {
            if (RoundDiv(_px, 100) == 480)
            {
                _px = 48000;
            }
            else
            {
                _px += _px > 48000 ? -100 : 100;
            }
        }
        else if (_camera == Camera.Slide)
        {
            if (_px > 20000)
            {
                _px -= Math.Max(1, (_px - 20000) / 20);
            }
            else if (_px < 20000)
            {
                _px += Math.Min(100, 20000 - _px);
            }
            else
            {
                _camera = Camera.Free;
            }
        }
        else
        {
            Roam();
        }
    }

    private void Roam()
    {
        if (_balance < 200)
        {
            _px += (_balance - 200) * 100 / 20;
        }
        else if (_vy > 0 && _onWater)
        {
            _px += _vy / 4;
        }

        if (_px >= 48000)
        {
            _px = 48000;
        }

        if (_challenge < _challengeGoal && _px >= 48000 && _vy > 0)
        {
            _challenge += RoundDiv(_vy, 1000);
        }
        else if (_challenge < _challengeGoal && Style > _challenge)
        {
            _challenge += 1;
        }
    }

    private void Climb()
    {
        if (_py > 38000 && _vy > 0)
        {
            if (_waterY > -15000)
            {
                Scroll();
            }
        }
        else if (_py < 10000 && _vy < 0)
        {
            Scroll();
        }
        else
        {
            _py += _vy;
        }
    }

    private void Scroll()
    {
        _waterY -= _vy;
        _ripplesY -= _vy;
    }

    private void PullAhead()
    {
        if (_vy > 0 && _onWater && _lastPy < _py)
        {
            _waveX -= _vy + ((_vx - 2000) / 10);
        }
        else
        {
            _waveX -= (_vx - 2000) / 10;
        }
    }

    /// <summary>A block of ice in survival: 0 off, 1 to come in, 2 in.</summary>
    private sealed class Ice
    {
        public int State { get; set; }

        public bool Shown { get; set; }

        public int X { get; set; }

        public int Y { get; set; }
    }

    /// <summary>What a wave has to show the judges.</summary>
    private sealed class Tally
    {
        public int Grind { get; set; }

        public int Tube { get; set; }

        public int Flips { get; set; }

        public int TrickFrames { get; set; }

        public int Spins { get; set; }

        public int Balance { get; set; } = 200;

        public int TrickGrind { get; set; }

        public int[] Combos { get; } = new int[6];
    }
}
