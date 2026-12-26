namespace Pspsps.Domain.Surf;

// In the air and landing, flips, the grind, the tube, balance, tricks, and survival's ice and shark (client/src/surf.ts).
public sealed partial class SurfRide
{
    private static readonly string[] Basics = ["wave", "lie", "hand", "dance"];
    private static readonly int[] TrickKeys = [KeyW, KeyS, KeyA, KeyD];

    // The tube pays a point more a tick past each of these.
    private static readonly int[] TubeBonusesOver = [1000, 2000, 3000];

    private string _trickType = "none";
    private int _trickFrame;
    private bool _doingTrick;
    private bool _doingAdvanced;
    private string _lastTrick = "none";
    private bool _canTrick;

    /// <summary>What a judge of <paramref name="like"/> (1 to 14) scores what this wave showed, 0 to 10.</summary>
    public int JudgeScore(int like)
    {
        var t = _tally;
        var score = like switch
        {
            1 => RoundDiv(t.Grind, 20),
            2 => RoundDiv(t.Tube, 150),
            3 => RoundDiv(t.Flips, 2),
            4 => Math.Min(RoundDiv(t.Grind, 20), 2) + Math.Min(RoundDiv(t.Tube, 70), 2) + Math.Min(RoundDiv(t.Flips, 2), 2)
                + Math.Min(RoundDiv(t.TrickFrames, 100), 2) + Math.Min(RoundDiv(t.Spins, 4), 2),
            5 => RoundDiv(t.TrickFrames, 300),
            6 => RoundDiv(t.Spins, 4),
            7 => RoundDiv(t.Balance, 20),
            8 => RoundDiv(t.TrickGrind, 30),
            _ => like is >= 9 and <= 14 ? RoundDiv(t.Combos[like - 9], 110) : 0,
        };
        return Math.Min(10, score);
    }

    // ---- in the air and landing ----

    private void InTheAir()
    {
        _onWater = false;
        _grinding = false;
        if (!_doingTrick)
        {
            return;
        }

        if (_holdCount > 0)
        {
            _holdCount -= 1;
            return;
        }

        _holdPoints += 1;
        _holdCount = _doingAdvanced ? (_flipsMade > 0 ? 0 : 1) : (_flipsMade > 0 ? 1 : 2);
    }

    private void Surface()
    {
        if (_onWater && !_wipeout)
        {
            Land();
        }
        else if (!_onWater)
        {
            Fly();
        }
    }

    private void Land()
    {
        _backTest = 1;
        _frontTest = 1;
        _stabilizing = false;
        if (_falling)
        {
            _wipeout = true;
            _balance -= 200;
        }
        else if (Math.Abs(_rotation) > 8000)
        {
            if (_jumped)
            {
                _balance -= _doingTrick || !Ahead(1100) ? 200 : 160;
                _doingTrick = false;
                _doingAdvanced = false;
            }
        }
        else if (_jumped)
        {
            CleanLanding();
        }

        _rotation = Wrap(-_angle * 100);
        _jumped = false;
        _flipSpeed = 0;
        _flipDegree = 0;
        _grindPoints = 0;
        _holdPoints = 0;
        _flipsMade = 0;
    }

    private void CleanLanding()
    {
        if (Ahead(1100))
        {
            _balance = 200;
            _didGrind = false;
        }
        else
        {
            _balance -= 200;
        }

        _flipsMade = RoundDiv(Math.Abs(_flipDegree), 36000);
        _tally.Flips += _flipsMade;
        Flips += _flipsMade;
        var flipPoints = FlipPointsOf(_flipsMade, _doingTrick);
        if (_flipsMade + _grindPoints + _holdPoints > 0 && Ahead(1100))
        {
            Style += flipPoints + _grindPoints + _holdPoints;
            _tally.Grind += _grindPoints;
        }
    }

    private void Fly()
    {
        if (_balance < 200 && !_wipeout)
        {
            _falling = true;
            _rotation = 0;
            _balance = 160;
        }

        _jumped = true;
        _vx += 100;
        if (_grinding)
        {
            _risk = 0;
        }
        else
        {
            _waveX -= RoundDiv(_risk, 100) * 100;
        }

        BackFlip();
        FrontFlip();
        _flipSpeed = Math.Clamp(_flipSpeed, -6200, 6200);
        if (Holding && !_falling && !_grinding)
        {
            _backTest = 0;
            _frontTest = 0;
            SlowFlip();
            _angle = -Degrees(-(MouseY - _py), MouseX - _px);
            if (_flipSpeed < 0)
            {
                Steady(-1);
            }
            else if (_flipSpeed > 0)
            {
                Steady(1);
            }

            _stabilizing = true;
        }
        else
        {
            _stabilizing = false;
        }

        _rotation = Wrap(_rotation + _flipSpeed);
        _flipDegree += _flipSpeed;
    }

    // A circle of the pointer, four diagonal moves one after the other: counter-clockwise flips backwards.
    private void BackFlip()
    {
        if (_backTest == 1 && !_falling && !_grinding && !_didGrind)
        {
            _backAt = [MouseX, MouseY];
            _backTest = 2;
            return;
        }

        (int X, int Y)? way = _backTest switch { 2 => (-1, 1), 3 => (1, 1), 4 => (1, -1), 5 => (-1, -1), _ => null };
        if (way is not { } w)
        {
            return;
        }

        if (w.X * (MouseX - _backAt[0]) > 100 && w.Y * (MouseY - _backAt[1]) > 100)
        {
            _backAt = [MouseX, MouseY];
            _backTest = _backTest == 5 ? 2 : _backTest + 1;
            _flipSpeed -= _backTest == 2 ? 400 : 200;
            if (_backTest == 2)
            {
                _frontTest = 0;
            }
        }
        else if (_backTest == 2)
        {
            _backTest = 1;
        }
    }

    // Clockwise flips forwards.
    private void FrontFlip()
    {
        if (_frontTest == 1 && !_falling && !_grinding && !_didGrind)
        {
            _frontAt = [MouseX, MouseY];
            _frontTest = 2;
            return;
        }

        (int X, int Y)? way = _frontTest switch { 2 => (1, 1), 3 => (-1, 1), 4 => (-1, -1), 5 => (1, -1), _ => null };
        if (way is not { } w)
        {
            return;
        }

        if (w.X * (MouseX - _frontAt[0]) > 100 && w.Y * (MouseY - _frontAt[1]) > 100)
        {
            _frontAt = [MouseX, MouseY];
            _frontTest = _frontTest == 5 ? 2 : _frontTest + 1;
            _flipSpeed += _frontTest == 2 ? 400 : 200;
            if (_frontTest == 2)
            {
                _backTest = 0;
            }
        }
        else if (_frontTest == 2)
        {
            _frontTest = 1;
        }
    }

    private void SlowFlip()
    {
        var s = _flipSpeed;
        if (s > 2000)
        {
            _flipSpeed -= 1000;
        }
        else if (s > 1000)
        {
            _flipSpeed -= 500;
        }
        else if (s > 0)
        {
            _flipSpeed -= 100;
        }
        else if (s < -2000)
        {
            _flipSpeed += 1000;
        }
        else if (s < -1000)
        {
            _flipSpeed += 500;
        }
        else if (s < 0)
        {
            _flipSpeed += 100;
        }
    }

    // Holding the button in a flip turns the cat on round to upright, in big steps while it spins fast.
    private void Steady(int way)
    {
        _flipSpeed += way * 100;
        var r = _rotation;
        var fast = way * _flipSpeed > 2000;
        var step = SteadyStep(Math.Abs(r), fast);
        if (step > 0)
        {
            _rotation = Wrap(r + (way * step));
            _flipDegree += way * step;
            return;
        }

        var rounded = RoundDiv(r, 100);
        if (rounded == 0)
        {
            return;
        }

        _flipDegree -= rounded * 100;
        _rotation = way < 0 && rounded < 0 ? r : 0;
        _flipSpeed = 0;
    }

    private static int SteadyStep(int r, bool fast) => r switch
    {
        > 12000 => fast ? 12000 : 4000,
        > 6000 => fast ? 6000 : 2000,
        > 3000 => fast ? 3000 : 1000,
        > 1000 => fast ? 1000 : 400,
        _ => 0,
    };

    // ---- the grind, the tube, risk, balance ----

    private void Grind()
    {
        _vy = 0;
        _ym = 0;
        _grinding = true;
        _flipSpeed = 0;
        _backTest = 1;
        _frontTest = 1;
        _angle = -Degrees(-(MouseY - _py), MouseX - _px);
        var target = _angle * 100;
        if (_rotation > target)
        {
            _rotation -= (_rotation - target) / 6;
        }

        if (_rotation < target)
        {
            _rotation += (target - _rotation) / 6;
        }

        if (_rotation is >= 8000 or <= -8000)
        {
            _balance -= 200;
            _wipeout = true;
            _rotation = 0;
            _grinding = false;
        }

        _flipsMade = RoundDiv(Math.Abs(_flipDegree), 36000);
        if (_grindCount > 0)
        {
            _grindCount -= 1;
            return;
        }

        _grindPoints += 1;
        if (_doingTrick)
        {
            _tally.TrickGrind += 1;
        }

        var lowest = 2;
        if (_doingAdvanced)
        {
            lowest = 0;
            _grindPoints += 1;
        }
        else if (_doingTrick)
        {
            lowest = 1;
        }

        _grindDefault += Math.Sign(lowest - _grindDefault);
        _grindCount = _grindDefault;
    }

    private void EndGrind()
    {
        _vy = -1000;
        _grinding = false;
        _didGrind = true;
        _grindCount = 1;
        _grindDefault = 1;
    }

    private void TubeTick()
    {
        if (_waveX > -100000 + _px - 48000 && _onWater && Gameplay)
        {
            ShootTube();
            return;
        }

        if (Gameplay && _inTube)
        {
            Style += _tubePoints;
            _tally.Tube += _tubePoints;
            LongestTube = Math.Max(LongestTube, _tubePoints);
        }

        _inTube = false;
        _tubePoints = 0;
        _tubeCount = 10;
        _tubeDefault = 10;
    }

    private void ShootTube()
    {
        _inTube = true;
        if (_tubeCount > 0)
        {
            _tubeCount -= 1;
            return;
        }

        _risk += 1;
        _tubePoints += 1;
        foreach (var over in TubeBonusesOver)
        {
            if (_tubePoints > over)
            {
                _tubePoints += 1;
            }
        }

        var lowest = _doingAdvanced ? 0 : _doingTrick ? 1 : 2;
        _tubeDefault += Math.Sign(lowest - _tubeDefault);
        _tubeCount = _tubeDefault;
    }

    private void Risky()
    {
        if (_risk > 0 && !_inTube)
        {
            _risk -= 1;
            if (_onWater)
            {
                _risk = 0;
            }
        }

        if (_waveX > -55000 + _px - 48000 && _onWater)
        {
            _balance -= _doingTrick ? 200 : 2;
        }

        if (_py > 38000 && _waterY + _baseOffset < -15000)
        {
            _balance -= 200;
        }
        else if (_py - _waterY - _baseOffset > 41000)
        {
            _balance -= _doingTrick ? 200 : 2;
        }
    }

    private void BalanceTick()
    {
        if (_balanceCount > 0)
        {
            _balanceCount -= 1;
        }

        _balance = Math.Max(_balance, 0);
        if (_balance < 2)
        {
            _wipeout = true;
            _rotation = 0;
        }
        else if (_balance < 200 && _balanceCount <= 0)
        {
            if (_tally.Balance > 0)
            {
                _tally.Balance -= 1;
            }

            Recover();
            _balanceCount = 2;
        }

        _balance = Math.Min(_balance, 200);
    }

    private void Recover()
    {
        var speed = (Math.Abs(_vx) + Math.Abs(_vy)) / 2;
        if (_py - _waterY < 41000 && _waveX < -50000 + _px - 48000 && _onWater)
        {
            if (Holding)
            {
                _balance += 8;
            }

            if (_leanBack)
            {
                _balance += 8;
            }

            _balance += speed switch
            {
                <= 1100 => 12,
                <= 1600 => 8,
                <= 2000 => 4,
                _ => _balance < 100 ? -1 : 2,
            };
        }
        else if (speed > 2000 && _balance < 100)
        {
            _balance -= 1;
        }
    }

    // ---- tricks: the keys, and how long each part of a trick plays (the names as in client/src/surf.ts) ----

    private void Tricks()
    {
        for (var k = 0; k < TrickKeys.Length; k++)
        {
            if ((_input.Buttons & TrickKeys[k]) == 0 || !TrickFrom(Basics[k], out var next))
            {
                continue;
            }

            if (_balance != 200)
            {
                _balance -= 200;
                return;
            }

            _doingTrick = true;
            next();
            return;
        }

        // No key moves the trick on: on the water a held trick is let go.
        if (_doingTrick && _onWater && SurfTables.BasicFrames.ContainsKey(_trickType))
        {
            SetTrick(_trickType + "-");
        }
    }

    // What pressing the key of <basic> does from the trick now; false when it does nothing.
    private bool TrickFrom(string basic, out Action next)
    {
        next = () => { };
        var type = _trickType;
        if (type == "none")
        {
            next = () => SetTrick(_onWater ? basic + "+" : basic + "^");
            return true;
        }

        if (type == basic)
        {
            return true;
        }

        if (!type.EndsWith('-'))
        {
            return false;
        }

        var inAir = type.EndsWith("^-", StringComparison.Ordinal);
        var first = type[..^(inAir ? 2 : 1)];
        if (!SurfTables.BasicFrames.ContainsKey(first) || first == basic)
        {
            return false;
        }

        var combo = SurfTables.ComboFor[first + "+" + basic];
        if (!inAir)
        {
            next = () =>
            {
                _doingAdvanced = true;
                SetTrick(_onWater ? first + ">" + combo + "+" : basic + "^");
            };
            return true;
        }

        next = () =>
        {
            if (_onWater)
            {
                return;
            }

            SetTrick(combo + "^");
            _lastTrick = first + "-";
        };
        return true;
    }

    private void SetTrick(string type)
    {
        if (type == _trickType)
        {
            return;
        }

        _trickType = type;
        _trickFrame = 0;
    }

    // The trick's own frames: points as it starts, a spin each loop in the air, back to the first trick after a combo.
    private void Animate()
    {
        _trickFrame++;
        var type = _trickType;
        var frame = _trickFrame;
        var starting = type.EndsWith('+');
        var ending = type.EndsWith('-') && !type.EndsWith("^-", StringComparison.Ordinal);
        var basic = starting || ending ? SurfTables.BasicFrames.GetValueOrDefault(type[..^1]) : 0;
        if (starting && basic > 0 && frame == basic)
        {
            SetTrick(type[..^1]);
            if (_canTrick)
            {
                Style += BasicPoints;
            }
        }
        else if (ending && basic > 0 && frame == basic)
        {
            SetTrick("none");
            _doingTrick = false;
        }
        else if (starting && type.Contains('>', StringComparison.Ordinal))
        {
            ComboStarting(type[..^1], frame);
        }
        else if (SurfTables.ComboFrames.ContainsKey(type))
        {
            ComboPlaying(type, frame);
        }
        else
        {
            InTheAirTrick(type, frame);
        }
    }

    private void ComboStarting(string combo, int frame)
    {
        if (!SurfTables.ComboFrames.TryGetValue(combo, out var frames) || frame != frames.Points)
        {
            return;
        }

        SetTrick(combo);
        if (!_canTrick)
        {
            return;
        }

        Style += ComboPoints;
        var which = SurfTables.ComboIndexOf(combo);
        if (Mode == SurfMode.Competition && which >= 0)
        {
            _tally.Combos[which] += ComboJudgeBonus;
        }
    }

    private void ComboPlaying(string combo, int frame)
    {
        if (frame != SurfTables.ComboFrames[combo].Back)
        {
            return;
        }

        SetTrick(combo[..combo.IndexOf('>', StringComparison.Ordinal)]);
        _doingAdvanced = false;
    }

    private void InTheAirTrick(string type, int frame)
    {
        var spun = type.EndsWith("^-", StringComparison.Ordinal);
        var first = type.Length > 1 ? type[..^(spun ? 2 : 1)] : "";
        if ((spun || type.EndsWith('^')) && SurfTables.BasicFrames.ContainsKey(first))
        {
            if (!spun && frame == SpinFrame)
            {
                Spin();
                SetTrick(first + "^-");
            }
            else if (_onWater && (spun || frame > SpinFrame))
            {
                SetTrick(first + "-");
            }

            return;
        }

        if (SurfTables.ComboIndexOf(type) < 0)
        {
            return;
        }

        if (frame % AirComboLoop == SpinFrame)
        {
            _doingAdvanced = true;
            Spin();
        }
        else if (frame % AirComboLoop == 0 && _onWater)
        {
            SetTrick(_lastTrick);
        }
    }

    private void Spin()
    {
        Spins += 1;
        _tally.Spins += 1;
    }

    private void CountTricks()
    {
        var combo = SurfTables.ComboIndexOf(_trickType);
        if (combo >= 0)
        {
            _tally.Combos[combo] += 1;
        }

        if (_doingTrick)
        {
            _tally.TrickFrames += 1;
        }

        if (!_wipeout && !_stabilizing && !_grinding && _balance == 200 && !_doingTrick)
        {
            SetTrick("none");
        }
    }

    // ---- survival: ice and the shark ----

    private void IceTick()
    {
        if (!Gameplay || _wipeout)
        {
            return;
        }

        foreach (var ice in _ice)
        {
            PlaceIce(ice);
        }

        foreach (var ice in _ice)
        {
            if (ice.Shown && Touches(ice.X + _ripplesX, ice.Y + _ripplesY, IceHalf))
            {
                _balance -= _doingTrick ? 200 : _px < 20000 ? 40 : 20;
            }
        }
    }

    private void PlaceIce(Ice ice)
    {
        if (ice.State == 1)
        {
            PutIce(ice);
            ice.State = 2;
            return;
        }

        if (!ice.Shown || ice.X >= -80000 - _ripplesX)
        {
            return;
        }

        if (ice.State == 0)
        {
            ice.Shown = false;
        }
        else
        {
            PutIce(ice);
        }
    }

    private void PutIce(Ice ice)
    {
        ice.Shown = true;
        ice.X = (_iceWarning ? 160000 : 128000) - _ripplesX;
        ice.Y = ((int)_dice.Below(300) + 301) * 100;
    }

    // Whether the cat's board touches a box of <half> sizes about (x, y).
    private bool Touches(int x, int y, int[] half) =>
        Math.Abs(x - _px) < half[0] + BoardHalf[0] && Math.Abs(y - _py) < half[1] + BoardHalf[1];

    private void SharkTick()
    {
        _waveX -= 600;
        if (_wipeout)
        {
            _sharkX += 10000 - _vx;
        }

        if (_sharkCount < 1)
        {
            _sharkX = Math.Max(_sharkX, -10000);
            _sharkX += _waveSpeed * 100;
            if (_sharkX < _px)
            {
                _sharkX += _sharkSpeed;
                _sharkSpeed += 1;
            }
            else
            {
                _sharkCount += 1;
            }
        }
        else
        {
            _sharkX += _waveSpeed * 100 / 2;
            if (_sharkX < _px - 160000)
            {
                SharkOn = false;
            }
        }

        if (SharkOn && Touches(_sharkX, _waterY + 40000, SharkHalf))
        {
            _falling = true;
            _rotation = 0;
            _balance = 160;
        }
    }
}
