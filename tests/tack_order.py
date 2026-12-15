"""Integration checks for element-scoped tack sequencing."""
from playwright.sync_api import expect


def verify_tack_order(page):
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.set_default_timeout(5000)
    expect(page.locator('#save')).to_be_enabled()
    page.click('nav a[href="#poszycie"]')
    expect(page.locator('iframe[name="wj-generator-poszycie"]')).to_be_visible()
    expect(page.frame_locator('iframe[name="wj-generator-poszycie"]').locator('.bar.files')).to_be_visible()
    sheet = page.frame(name='wj-generator-poszycie')
    sheet.set_input_files('#dxf', {
        'name':'line.dxf', 'mimeType':'text/plain',
        'buffer':b'0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n11\n100\n21\n100\n0\nENDSEC\n0\nEOF\n',
    })
    expect(sheet.locator('#drawingName')).to_contain_text('line.dxf')
    sheet.click('[data-sheet=tacks]')
    sheet.evaluate("""() => {
      const l = layouts[active];
      l.welds = [[0,0],[0,240],[40,0],[40,60]].map((p,i)=>({p,element:1,seam:i<2?1:2}));
      l.tacks = Array.from({length:25},(_,i)=>({p:[0,i*10],element:1,seam:1,fromWeld:true}));
      l.tacks.push({element:1,seam:2,p:[40,30]},{element:1,p:[55,5]});
      l.tacks.splice(2,0,{element:2,p:[20,10]});
      activate(0); update();
    }""")
    before = sheet.evaluate("collect()")
    sheet.click('#planOpen')
    sheet.select_option('#planScope','1')
    sheet.select_option('#planStrategy','groups')
    expect(sheet.locator('#planPosition')).to_contain_text('P14')
    assert sheet.locator('#planSequence button').all_text_contents()[:6] == ['P14','P15','P16','P13','P12','P11']
    sheet.fill('#planSize','0')
    expect(sheet.locator('#planApply')).to_be_disabled()
    sheet.fill('#planSize','3')
    sheet.select_option('#planSpeed','100')
    sheet.click('#planPlay')
    sheet.wait_for_function('Number($("planSeek").value)>1')
    sheet.click('#planPlay')
    sheet.fill('#planSeek','27')
    expect(sheet.locator('#planPosition')).to_contain_text('Krok 27 z 27')
    sheet.click('#planCancel')
    assert sheet.evaluate('collect()') == before
    sheet.click('#planOpen')
    sheet.select_option('#planMode','manual')
    sheet.fill('#planManual','1,1,2')
    expect(sheet.locator('#planApply')).to_be_disabled()
    sheet.fill('#planManual','2,1,0')
    expect(sheet.locator('#planPosition')).to_contain_text('S2')
    sheet.select_option('#planScope','1')
    sheet.select_option('#planStrategy','split')
    sheet.click('#planApply')
    after = sheet.evaluate('collect()')
    a = after['layouts'][0]['tacks']
    assert [p['p'][1] for p in a if p.get('seam') == 1] == list(range(120,241,10))+list(range(110,-1,-10))
    assert a[2] == before['layouts'][0]['tacks'][2]
    assert [p['p'] for p in a[-2:]] == [[40,30],[55,5]]
    assert after['layouts'][1:] == before['layouts'][1:]
    sheet.click('#undoLayout')
    assert sheet.evaluate('points') == before['layouts'][0]['tacks']
    sheet.click('#redoLayout')
    assert sheet.evaluate('points') == a
    sheet.click('#tackLS')
    expect(sheet.locator('#tackPlanRows tr')).to_have_count(27)
    assert sheet.locator('#tackPlanRows tr').first.get_attribute('data-point') == '1'
    assert sheet.evaluate("""() => {
      const rows = [...$('tackPlanRows').rows];
      return rows.every((r,i) => {
        const y = Number(r.cells[1].textContent.split('/')[1]);
        const point = points.filter(p=>p.element===1)[i];
        return Math.abs(y-(num($('lsY').value)+(base[1]-point.p[1])*cfg().s))<0.001;
      });
    }""")
    sheet.press('#tackProgram','Escape')
    sheet.evaluate('restore(collect())')
    sheet.click('#planOpen')
    sheet.click('#planReset')
    sheet.click('#planApply')
    assert sheet.evaluate('points.map(p=>p.p)') == [pt['p'] for pt in before['layouts'][0]['tacks']]
    assert sheet.evaluate("""() => {
      for (let n=1;n<32;n++) {
        const entries=Array.from({length:n},(_,i)=>({id:i,rank:i,point:{p:[0,i],seam:1}}));
        const gs=tackOrder.groups(entries,new Map(),1,[]);
        for (const strategy of [...$('planStrategy').options].map(o=>o.value)) {
          for (const reverse of [true,false]) {
            const route=tackOrder.plan(entries,gs,{strategy,reverse,size:3,scope:'all',mode:'current'});
            if (route.length!==n || new Set(route.map(e=>e.id)).size!==n) return false;
          }
        }
      }
      return true;
    }""")
    # A semicircle of radius 10 at scale 2 has a half-length of 10*pi.
    assert sheet.evaluate("""() => {
      const p=[[10,0],[0,10],[-10,0]];
      const features=['start','mid','end','center'].map((type,i)=>({type,path:1,p:p[i]||[0,0]}));
      const seam=p.map(p=>({point:{p}}));
      const entries=[2,0,1].map((id,rank)=>({id,rank,point:{p:p[id],seam:1}}));
      const [g]=tackOrder.groups(entries,new Map([[1,seam]]),2,features);
      return !g.fallback && Math.abs(g.mid-10*Math.PI)<1e-8 &&
        g.items.map(e=>e.id).join() === '0,1,2' && Math.abs(g.items[1].at-g.mid)<1e-8;
    }""")
    assert not errors, errors
