#include <Geode/Geode.hpp>
#include <Geode/ui/Popup.hpp>
#include <Geode/ui/Button.hpp>
#include <Geode/ui/Label.hpp>
#include <Geode/ui/NineSlice.hpp>
#include <Geode/ui/BasedButtonSprite.hpp>
#include <Geode/binding/ButtonSprite.hpp>
#include <Geode/binding/FMODAudioEngine.hpp>
#include <Geode/binding/PlayLayer.hpp>
#include <Geode/modify/EndLevelLayer.hpp>
#include <Geode/modify/MenuLayer.hpp>

#include <algorithm>
#include <deque>
#include <random>

#include "Questions.hpp"

using namespace geode::prelude;

namespace {
    std::mt19937& rng() {
        static std::mt19937 gen{std::random_device{}()};
        return gen;
    }

    template <class T>
    T const& pickRandom(std::vector<T> const& items) {
        std::uniform_int_distribution<size_t> dist(0, items.size() - 1);
        return items.at(dist(rng()));
    }

    // Saved stats (kept between game sessions)
    int64_t stat(char const* key) {
        return Mod::get()->getSavedValue<int64_t>(key, 0);
    }
    void setStat(char const* key, int64_t value) {
        Mod::get()->setSavedValue<int64_t>(key, value);
    }

    // Shows every question once before repeating, and brings back
    // questions you got wrong a few turns later so you can try again.
    class QuestionPicker {
    public:
        static QuestionPicker& get() {
            static QuestionPicker picker;
            return picker;
        }

        size_t next() {
            if (!m_retry.empty() && m_sinceRetry >= 3) {
                m_sinceRetry = 0;
                auto index = m_retry.front();
                m_retry.pop_front();
                return index;
            }
            if (m_bag.empty()) {
                auto count = getQuestions().size();
                for (size_t i = 0; i < count; i++) {
                    m_bag.push_back(i);
                }
                std::shuffle(m_bag.begin(), m_bag.end(), rng());
            }
            auto index = m_bag.back();
            m_bag.pop_back();
            m_sinceRetry++;
            return index;
        }

        void missed(size_t index) {
            if (std::find(m_retry.begin(), m_retry.end(), index) == m_retry.end()) {
                m_retry.push_back(index);
            }
        }

    private:
        std::vector<size_t> m_bag;
        std::deque<size_t> m_retry;
        int m_sinceRetry = 0;
    };

    std::vector<std::string> const CHEERS = {
        "Correct!", "Nice!", "You got it!", "Mendel would be proud!",
        "Genetics genius!", "Dominant answer!", "Perfect!"
    };
    std::vector<std::string> const OOPS = {
        "Not quite.", "Oof!", "Close one!", "Almost!"
    };

    ccColor3B const COLOR_NEUTRAL = {40, 90, 170};
    ccColor3B const COLOR_RIGHT = {40, 170, 60};
    ccColor3B const COLOR_WRONG = {200, 45, 45};
    ccColor3B const COLOR_DIM = {70, 70, 90};
}

class QuizPopup : public Popup {
protected:
    size_t m_index = 0;
    bool m_studyMode = false;
    bool m_answered = false;
    std::vector<int> m_order; // on-screen slot -> index in Question::choices
    std::vector<NineSlice*> m_answerBgs;
    std::vector<Button*> m_answerBtns;
    Label* m_statsLabel = nullptr;
    Label* m_feedbackLabel = nullptr;

    bool init(size_t index, bool studyMode) {
        if (!Popup::init(420.f, 300.f)) return false;

        m_index = index;
        m_studyMode = studyMode;
        auto const& q = getQuestions().at(index);

        this->setTitle(studyMode ? "Study Mode" : "Genetics Check!");

        // After a level you have to answer before you can close it
        m_closeBtn->setVisible(studyMode);

        m_statsLabel = Label::create("", "chatFont.fnt");
        m_statsLabel->setColor({180, 220, 255});
        m_mainLayer->addChildAtPosition(m_statsLabel, Anchor::Top, {0.f, -42.f});
        this->updateStats();

        auto questionLabel = Label::create(q.prompt, "chatFont.fnt");
        questionLabel->setAlignment(Label::Alignment::Center);
        questionLabel->setFitBox({390.f, 50.f}, 1.f);
        m_mainLayer->addChildAtPosition(questionLabel, Anchor::Top, {0.f, -80.f});

        // Shuffle answer order (but keep True/False in order)
        size_t count = q.choices.size();
        for (size_t i = 0; i < count; i++) {
            m_order.push_back(static_cast<int>(i));
        }
        bool trueFalse = count == 2 && q.choices.at(0) == "True" && q.choices.at(1) == "False";
        if (!trueFalse) {
            std::shuffle(m_order.begin(), m_order.end(), rng());
        }

        CCSize const btnSize = {188.f, 40.f};
        for (size_t slot = 0; slot < count; slot++) {
            auto node = CCNode::create();
            node->setContentSize(btnSize);
            node->setAnchorPoint({0.5f, 0.5f});

            auto bg = NineSlice::create("square02b_001.png");
            bg->setScaleMultiplier(.5f);
            bg->setContentSize(btnSize);
            bg->setColor(COLOR_NEUTRAL);
            node->addChildAtPosition(bg, Anchor::Center);

            auto text = Label::create(q.choices.at(m_order.at(slot)), "bigFont.fnt");
            text->setAlignment(Label::Alignment::Center);
            text->setFitBox({btnSize.width - 16.f, btnSize.height - 8.f}, .5f);
            node->addChildAtPosition(text, Anchor::Center);

            auto btn = Button::createWithNode(node, [this, slot](Button*) {
                this->onAnswer(slot);
            });

            float x = (slot % 2 == 0) ? -98.f : 98.f;
            float y = count <= 2 ? -5.f : (slot < 2 ? 18.f : -28.f);
            m_mainLayer->addChildAtPosition(btn, Anchor::Center, {x, y});

            m_answerBgs.push_back(bg);
            m_answerBtns.push_back(btn);
        }

        m_feedbackLabel = Label::createRich(
            fmt::format("<cy>Section {}</c>: tap the right answer!", q.section), "chatFont.fnt"
        );
        m_feedbackLabel->setAlignment(Label::Alignment::Center);
        m_feedbackLabel->setFitBox({390.f, 40.f}, .9f);
        m_mainLayer->addChildAtPosition(m_feedbackLabel, Anchor::Bottom, {0.f, 72.f});

        return true;
    }

    void updateStats() {
        auto answered = stat("answered");
        auto correct = stat("correct");
        auto percent = answered > 0 ? (correct * 100 / answered) : 0;
        m_statsLabel->setText(fmt::format(
            "Streak: {}   Best: {}   Score: {}/{} ({}%)",
            stat("streak"), stat("best-streak"), correct, answered, percent
        ));
        m_statsLabel->setLimitLabelWidth(380.f, .6f, .3f);
    }

    void onAnswer(size_t slot) {
        if (m_answered) return;
        m_answered = true;

        auto const& q = getQuestions().at(m_index);
        bool right = m_order.at(slot) == q.correct;

        // Color the answers: right one green, your wrong pick red
        for (size_t s = 0; s < m_answerBtns.size(); s++) {
            m_answerBtns.at(s)->setEnabled(false);
            if (m_order.at(s) == q.correct) {
                m_answerBgs.at(s)->setColor(COLOR_RIGHT);
            }
            else if (s == slot) {
                m_answerBgs.at(s)->setColor(COLOR_WRONG);
            }
            else {
                m_answerBgs.at(s)->setColor(COLOR_DIM);
            }
        }

        // Update saved stats
        setStat("answered", stat("answered") + 1);
        int64_t streak = 0;
        if (right) {
            setStat("correct", stat("correct") + 1);
            streak = stat("streak") + 1;
            setStat("streak", streak);
            if (streak > stat("best-streak")) {
                setStat("best-streak", streak);
            }
        }
        else {
            setStat("streak", 0);
            QuestionPicker::get().missed(m_index);
        }
        this->updateStats();

        // Explain the answer
        std::string feedback;
        if (right) {
            feedback = fmt::format("<cg>{}</c> {}", pickRandom(CHEERS), q.why);
            if (streak > 0 && streak % 5 == 0) {
                feedback += fmt::format(" <co>{} in a row!</c>", streak);
            }
        }
        else {
            feedback = fmt::format(
                "<cr>{}</c> Answer: <cy>{}</c>. {}",
                pickRandom(OOPS), q.choices.at(q.correct), q.why
            );
        }
        m_feedbackLabel->setRichText(feedback);
        m_feedbackLabel->setFitBox({390.f, 40.f}, .9f);

        if (Mod::get()->getSettingValue<bool>("sounds")) {
            FMODAudioEngine::get()->playEffect(right ? "achievement_01.ogg" : "explode_11.ogg");
        }

        auto nextSpr = ButtonSprite::create(
            m_studyMode ? "Next" : "Continue", "goldFont.fnt", "GJ_button_01.png", .8f
        );
        auto nextBtn = Button::createWithNode(nextSpr, [this](Button*) {
            this->onNext();
        });
        m_mainLayer->addChildAtPosition(nextBtn, Anchor::Bottom, {0.f, 26.f});

        m_closeBtn->setVisible(true);
    }

    void onNext() {
        bool studyMode = m_studyMode;
        this->onClose(nullptr);
        if (studyMode) {
            // Open the next question right away in Study Mode
            Loader::get()->queueInMainThread([] {
                QuizPopup::open(true);
            });
        }
    }

    void keyBackClicked() override {
        // After a level, you must answer before leaving
        if (!m_answered && !m_studyMode) return;
        Popup::keyBackClicked();
    }

public:
    static QuizPopup* create(size_t index, bool studyMode) {
        auto ret = new QuizPopup();
        if (ret->init(index, studyMode)) {
            ret->autorelease();
            return ret;
        }
        delete ret;
        return nullptr;
    }

    static void open(bool studyMode) {
        if (getQuestions().empty()) return;
        auto index = QuestionPicker::get().next();
        if (auto popup = QuizPopup::create(index, studyMode)) {
            popup->show();
        }
    }
};

// Ask a question every time the "level complete" screen appears
class $modify(QuizEndLevelLayer, EndLevelLayer) {
    void customSetup() {
        EndLevelLayer::customSetup();

        auto mod = Mod::get();
        if (!mod->getSettingValue<bool>("enabled")) return;
        if (m_playLayer && m_playLayer->m_isPracticeMode && !mod->getSettingValue<bool>("practice-mode")) return;

        auto every = std::max<int64_t>(1, mod->getSettingValue<int64_t>("every-n-levels"));
        auto beaten = stat("levels-beaten") + 1;
        setStat("levels-beaten", beaten);
        if (beaten % every != 0) return;

        // Wait for the level-complete screen to finish dropping in
        this->runAction(CCSequence::create(
            CCDelayTime::create(.75f),
            CallFuncExt::create([] {
                QuizPopup::open(false);
            }),
            nullptr
        ));
    }
};

// "?" button on the main menu opens Study Mode (unlimited questions)
class $modify(QuizMenuLayer, MenuLayer) {
    bool init() {
        if (!MenuLayer::init()) return false;
        if (!Mod::get()->getSettingValue<bool>("menu-button")) return true;

        auto menu = this->getChildByID("bottom-menu");
        if (!menu) return true;

        auto icon = Label::create("?", "bigFont.fnt");
        icon->setScale(.9f);
        auto spr = CircleButtonSprite::create(icon, CircleBaseColor::Cyan, CircleBaseSize::MediumAlt);
        auto btn = CCMenuItemExt::createSpriteExtra(spr, [](CCMenuItemSpriteExtra*) {
            QuizPopup::open(true);
        });
        btn->setID("study-button"_spr);
        menu->addChild(btn);
        menu->updateLayout();

        return true;
    }
};
