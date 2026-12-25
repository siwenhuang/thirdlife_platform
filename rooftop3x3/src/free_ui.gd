extends RefCounted
var m
var spot_button
var home_button

func _init(main):
	m=main

func build():
	spot_button=m.button(m.training,"換點  Q",892,22,106,48,next_spot,"215373",18)
	home_button=m.button(m.training,"返回主場",23,81,142,45,m.abandon,m.INK,18)
	configure(false)

func configure(free):
	spot_button.visible=free
	home_button.visible=free
	m.slow_button.visible=not free
	m.reset_button.text="回定點 R" if free else "重來  R"
	m.advance_button.text="下一格  F"
	m.tally.add_theme_font_size_override("font_size",20 if free else 21)

func next_spot():
	if m.practice and m.practice.index==m.Game.FREE:
		move_to((m.practice.spot+1)%m.Practice.SPOTS.size())

func move_to(i):
	m.practice.spot=i
	if m.mode=="pause": m.resume()
	m.retry()

func restart():
	m.free_play()

func refresh():
	var g=m.game
	var p=m.practice
	var player=g.actors[0]
	var pct="%d%%"%roundi(100.0*p.hits/p.attempts) if p.attempts else "—"
	m.timeline.visible=false
	m.badges.identity.text="自由練球   /   #%d"%player.number
	m.tally.text="命中  %d / %d      命中率  %s      連進  %d"%[p.hits,p.attempts,pct,p.streak]
	var dist=player.pos.distance_to(g.RIM)
	var report="距籃框  %.1f m    ·    %s    ·    最高連進  %d"%[dist,"三分" if dist>g.ARC else "兩分",p.best]
	if g.phase==g.Phase.SHOT: report="球在空中    ·    %.1f m"%g.release_pos.distance_to(g.RIM)
	elif p.feedback>0: report=p.result+"    /    "+p.report
	if m.speed_mode==2: report="逐格模式    ·    F 下一格    ·    T 恢復速度"
	elif m.speed_mode==1: report="半速   /   "+report
	m.badges.report.text=report
	m.advance_button.text="下一格  F"
	if p.feedback>0 and g.notice.begins_with(p.result): m.badges.flash.text=""
	var touch=not m.compact
	var hint="WASD 或左搖桿移動    /    按住投籃，綠區放開" if touch else "WASD 移動    /    按住 L 投籃，指針到綠區放開"
	if m.pad_hints: hint="左搖桿移動    /    按住 X 投籃，指針到綠區放開"
	if g.phase in [g.Phase.SHOT,g.Phase.RESET]:
		hint="球會自動回到手上，現在就能移動到下一個位置"
	elif g.at_rim(): hint="抬球時按「拉桿」換手" if touch else "抬球時按 K 拉桿換手"
	elif g.charge>=0: hint="指針到綠區時放開"
	elif g.fake_time>0: hint="按「突破」切入" if touch else "按 K 突破切入"
	elif g.chain.in_range(g,player): hint="按住右下主鍵攻框，抬球時可拉桿" if touch else "按住 L 攻框，抬球時按 K 拉桿"
	elif player.dash>0: hint="反向切入，或再按一次接後撤步" if touch else "反向變向    /    再按 K 後撤    /    L 跳投"
	elif p.attempts>0 and not touch: hint="K 突破    /    輕點 L 假投    /    Q 換點    /    R 回定點"
	m.badges.hint.text=hint

func pause():
	var p=m.panel
	var practice=m.practice
	m.plate(p,245,80,790,560,"0b1931fc",24,"385477",2)
	m.words(p,"自由練球",294,108,320,64,36,"ffffff",true)
	m.words(p,"不計戰績    /    最高連進  %d"%practice.best,585,117,390,46,19,m.CYAN)
	m.words(p,"選擇位置，立即繼續練球",295,186,600,44,21,"d0dff3",true)
	for i in m.Practice.SPOTS.size():
		m.button(p,m.Practice.LOCATIONS[i],295+i%3*236,242+floori(i/3.0)*72,217,58,move_to.bind(i),m.CYAN if practice.spot==i else "213b5b",20)
	m.words(p,"Q   換點      R   回定點      T   切換速度      F   逐格",282,384,716,50,19)
	m.button(p,"返回主場",295,461,217,60,m.abandon)
	m.button(p,"清空統計",531,461,217,60,restart)
	m.button(p,"專項練習",767,461,217,60,m.drill_menu)
	m.button(p,"繼續練球",295,543,689,63,m.resume,m.GOLD,23)
