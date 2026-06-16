import os
import time
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, render_template, jsonify, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for the parsed feed
feed_cache = {
    "data": None,
    "timestamp": 0
}
CACHE_DURATION = 300  # 5 minutes in seconds

def parse_feed_xml(xml_data):
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    feed_title = "BigQuery Release Notes"
    title_el = root.find('atom:title', ns)
    if title_el is not None and title_el.text:
        feed_title = title_el.text
        
    for entry in root.findall('atom:entry', ns):
        title = entry.find('atom:title', ns)
        date_str = title.text if title is not None else "Unknown Date"
        
        updated = entry.find('atom:updated', ns)
        updated_str = updated.text if updated is not None else ""
        
        link_el = entry.find('atom:link', ns)
        link_href = link_el.attrib.get('href') if link_el is not None else "https://cloud.google.com/bigquery/docs/release-notes"
        
        id_el = entry.find('atom:id', ns)
        entry_id = id_el.text if id_el is not None else ""
        
        content_el = entry.find('atom:content', ns)
        html_content = content_el.text if content_el is not None else ""
        
        soup = BeautifulSoup(html_content, 'html.parser')
        headers = soup.find_all(['h3', 'h4'])
        
        if not headers:
            # Fallback: treat the entire entry as one update
            text_content = soup.get_text(separator=' ').strip()
            text_content = ' '.join(text_content.split())
            entries.append({
                'id': entry_id,
                'date': date_str,
                'timestamp': updated_str,
                'type': 'Update',
                'content_html': html_content,
                'content_text': text_content,
                'link': link_href
            })
        else:
            # Parse subsections
            for index, header in enumerate(headers):
                change_type = header.get_text(strip=True)
                
                # Gather siblings until the next header
                siblings = []
                sibling = header.next_sibling
                while sibling and sibling.name not in ['h3', 'h4']:
                    if sibling.name:
                        siblings.append(sibling)
                    sibling = sibling.next_sibling
                
                content_html_sub = "".join(str(s) for s in siblings)
                
                # Create a temporary soup to extract text cleanly
                sub_soup = BeautifulSoup(content_html_sub, 'html.parser')
                content_text_sub = sub_soup.get_text(separator=' ').strip()
                content_text_sub = ' '.join(content_text_sub.split())
                
                sub_id = f"{entry_id}_{index}"
                
                entries.append({
                    'id': sub_id,
                    'date': date_str,
                    'timestamp': updated_str,
                    'type': change_type,
                    'content_html': content_html_sub,
                    'content_text': content_text_sub,
                    'link': link_href
                })
                
    return feed_title, entries

def fetch_and_parse_feed(force=False):
    global feed_cache
    current_time = time.time()
    
    # Return cache if valid and force is False
    if not force and feed_cache["data"] and (current_time - feed_cache["timestamp"] < CACHE_DURATION):
        return feed_cache["data"], False  # False means served from cache
        
    # Fetch feed
    headers = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
    }
    response = requests.get(FEED_URL, headers=headers, timeout=15)
    response.raise_for_status()
    
    # Parse xml
    feed_title, entries = parse_feed_xml(response.content)
    
    # Format result
    result = {
        "feed_title": feed_title,
        "entries": entries,
        "last_fetched": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(current_time))
    }
    
    # Update cache
    feed_cache["data"] = result
    feed_cache["timestamp"] = current_time
    
    return result, True  # True means fetched fresh

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        data, fetched_fresh = fetch_and_parse_feed(force=force_refresh)
        return jsonify({
            "status": "success",
            "source": "live" if fetched_fresh else "cache",
            "data": data
        })
    except Exception as e:
        # If live fetch failed but we have cache, fallback to cache
        if feed_cache["data"]:
            return jsonify({
                "status": "partial_success",
                "message": f"Failed to fetch live feed: {str(e)}. Displaying cached data.",
                "source": "cache_fallback",
                "data": feed_cache["data"]
            })
        return jsonify({
            "status": "error",
            "message": str(e)
        }), 500

if __name__ == '__main__':
    # Use environment variables if present, otherwise default to local development port
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
